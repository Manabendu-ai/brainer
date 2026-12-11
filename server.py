#!/usr/bin/env python3
"""
AML Quiz — offline LAN server  (Python 3.8+, standard library only — nothing to install)

  Start:   python server.py            (Windows: double-click start-server.bat)
  Options: python server.py --port 8000 --module module1

What it does
  * Serves the quiz site to every lab PC:  students → http://<this-laptop-IP>:8000
                                           instructor → http://<this-laptop-IP>:8000/host.html
  * Relays live messages between the instructor dashboard and all students (Server-Sent Events).
  * Keeps the ANSWER KEY on this laptop: students' browsers receive questions without answers.
  * Checks the host PIN here (with a wrong-PIN lockout) — students cannot open the dashboard.
  * Saves every answer to data/  — if the dashboard browser is refreshed or closed, or this
    server is restarted, the instructor logs in again and all results come back.
"""
import argparse, hashlib, hmac, http.server, json, os, re, secrets, socket, socketserver
import sys, threading, time, urllib.parse
from http import cookies

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'data')
DEFAULT_PIN = 'aml2026'
MAX_TRIES, LOCK_SECONDS = 3, 30

# files the browser may load (everything else — server.py, data/, _backup/ — is refused)
STATIC = re.compile(r'^/(index\.html|host\.html|bg-dotgrid\.js|server-mode\.js|css/[\w.-]+\.css|js/[\w.-]+\.js|questions/[\w.-]+\.js)$')
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8'}

# message types a student page is allowed to send (anything else from a student is rejected)
STUDENT_TYPES = {'join', 'beat', 'ans', 'retract', 'tab', 'done', 'flag', 'getresult'}
# host actions that change saved results and must be replayed after a dashboard refresh
HOST_LOGGED = {'unfreeze', 'reentry'}


# --------------------------------------------------------------------------- utilities
def now_ms():
    return int(time.time() * 1000)


def lan_ips():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))          # no packet is sent; just picks the LAN interface
        ips.add(s.getsockname()[0]); s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    ips.discard('127.0.0.1')
    return sorted(ips) or ['127.0.0.1']


def read_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_json(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False)
    os.replace(tmp, path)


# --------------------------------------------------------------------------- question bank
class Bank:
    """Reads questions/<module>.js (JSON between /*BANK-START*/ and /*BANK-END*/)."""
    def __init__(self, module):
        self.module = module
        self.path = os.path.join(ROOT, 'questions', module + '.js')
        self._mtime, self.full, self.public_js, self.full_js = None, None, b'', b''
        self.load()

    def load(self):
        m = os.path.getmtime(self.path)
        if m == self._mtime:
            return
        text = open(self.path, encoding='utf-8').read()
        try:
            head, rest = text.split('/*BANK-START*/', 1)
            body = rest.split('/*BANK-END*/', 1)[0]
            data = json.loads(body)
        except (ValueError, IndexError) as e:
            raise SystemExit('Cannot read %s: %s' % (self.path, e))
        public = dict(data, questions=[{k: q[k] for k in ('id', 'topic', 'd', 'q', 'o')} for q in data['questions']])
        name = data.get('id', self.module)
        wrap = 'window.QUIZ_BANKS = window.QUIZ_BANKS || {};\nwindow.QUIZ_BANKS.%s = %s;\n'
        self.full = data
        self.full_js = text.encode('utf-8')
        self.public_js = (('/* answers are kept on the instructor\'s laptop */\n' + wrap) % (name, json.dumps(public, ensure_ascii=False))).encode('utf-8')
        self._mtime = m
        print('  question bank: %s  (%d questions)' % (data.get('title', name), len(data['questions'])))


# --------------------------------------------------------------------------- live state
class Hub:
    """Message relay + persistent session log."""
    def __init__(self):
        os.makedirs(DATA, exist_ok=True)
        self.cond = threading.Condition()
        self.seq = now_ms()                 # ids keep growing across server restarts, so browsers that
                                            # reconnect after a restart still receive every new message
        self.buf = []                       # (id, target, json_text) — recent messages for SSE
        self.meta = read_json(os.path.join(DATA, 'session.json'), None)
        self.log = self._read_log(self.meta['code']) if self.meta else []
        self.clients = {'host': 0, 'student': 0}

    # ---- session log (what the dashboard replays after a refresh / server restart)
    def _log_path(self, code):
        return os.path.join(DATA, 'session-%s.jsonl' % re.sub(r'\W', '', str(code)))

    def _read_log(self, code):
        out = []
        try:
            with open(self._log_path(code), encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    if line:
                        try: out.append(json.loads(line))
                        except ValueError: pass
        except OSError:
            pass
        return out

    def set_meta(self, meta):
        with self.cond:
            if not self.meta or self.meta.get('code') != meta.get('code'):
                self.log = self._read_log(meta.get('code'))      # new session (or switching back to one)
            self.meta = meta
            write_json(os.path.join(DATA, 'session.json'), meta)

    def record(self, msg):
        if not self.meta or msg.get('code') != self.meta.get('code'):
            return
        msg = dict(msg, _ts=now_ms())
        with self.cond:
            self.log.append(msg)
            with open(self._log_path(self.meta['code']), 'a', encoding='utf-8') as f:
                f.write(json.dumps(msg, ensure_ascii=False) + '\n')

    # ---- relay
    def publish(self, target, msg):
        text = json.dumps(msg, ensure_ascii=False)
        with self.cond:
            self.seq += 1
            self.buf.append((self.seq, target, text))
            if len(self.buf) > 20000:
                del self.buf[:5000]
            self.cond.notify_all()

    def since(self, last, role, timeout):
        """messages for `role` with id > last (ids are consecutive, so slice instead of scanning)"""
        with self.cond:
            def ready():
                if not self.buf or self.buf[-1][0] <= last:
                    return []
                start = max(0, last - self.buf[0][0] + 1)
                return [m for m in self.buf[start:] if m[1] == role]
            items = ready()
            if not items:
                self.cond.wait(timeout)
                items = ready()
            return items, self.seq


# --------------------------------------------------------------------------- auth
class Auth:
    def __init__(self):
        self.cfg_path = os.path.join(DATA, 'config.json')
        self.cfg = read_json(self.cfg_path, {})
        self.tokens = set()
        self.fails = {}                      # ip -> [count, locked_until]
        self.lock = threading.Lock()

    def _hash(self, pin, salt):
        return hashlib.pbkdf2_hmac('sha256', pin.encode('utf-8'), salt.encode('utf-8'), 60000).hex()

    def check_pin(self, pin):
        if 'pin_hash' in self.cfg:
            return hmac.compare_digest(self._hash(pin, self.cfg['salt']), self.cfg['pin_hash'])
        return hmac.compare_digest(pin, DEFAULT_PIN)

    def set_pin(self, pin):
        salt = secrets.token_hex(8)
        self.cfg.update(salt=salt, pin_hash=self._hash(pin, salt))
        write_json(self.cfg_path, self.cfg)

    def locked(self, ip):
        with self.lock:
            f = self.fails.get(ip)
            return max(0, f[1] - time.time()) if f else 0

    def login(self, ip, pin):
        """returns (token|None, seconds_locked, tries_left)"""
        with self.lock:
            f = self.fails.setdefault(ip, [0, 0])
            if f[1] > time.time():
                return None, f[1] - time.time(), 0
            if self.check_pin(pin):
                self.fails.pop(ip, None)
                t = secrets.token_urlsafe(24); self.tokens.add(t)
                return t, 0, MAX_TRIES
            f[0] += 1
            if f[0] >= MAX_TRIES:
                f[0], f[1] = 0, time.time() + LOCK_SECONDS
                return None, LOCK_SECONDS, 0
            return None, 0, MAX_TRIES - f[0]


# --------------------------------------------------------------------------- HTTP
class Handler(http.server.BaseHTTPRequestHandler):
    server_version = 'AMLQuiz/1.0'
    protocol_version = 'HTTP/1.1'

    # quieter console: only errors
    def log_message(self, fmt, *args):
        pass

    # ---- helpers
    def _ip(self):
        return self.client_address[0]

    def _is_host(self):
        c = cookies.SimpleCookie(self.headers.get('Cookie', ''))
        return 'aml_host' in c and c['aml_host'].value in self.server.auth.tokens

    def _send(self, code, body=b'', ctype='application/json; charset=utf-8', extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode('utf-8')
        elif isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > 1_000_000:
            return None
        try:
            return json.loads(self.rfile.read(n) or b'{}')
        except ValueError:
            return None

    # ---- GET
    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(url.path)
        q = urllib.parse.parse_qs(url.query)
        srv = self.server
        if path in ('/', ''):
            path = '/index.html'
        if path == '/api/events':
            return self._events(q.get('role', ['student'])[0], q.get('since', [''])[0])
        if path == '/server-mode.js':
            info = {'urls': ['http://%s:%d' % (ip, srv.port) for ip in lan_ips()], 'module': srv.bank.module}
            return self._send(200, 'window.AML_SERVER = %s;\n' % json.dumps(info), MIME['.js'])
        if path == '/api/rules':                       # public: what the join page shows before a student joins
            st = (srv.hub.meta or {}).get('settings') or {}
            return self._send(200, {'rules': st.get('rules', ''), 'n': len(srv.bank.full['questions']), 'moduleMinutes': 7})
        if path == '/api/bank':
            if not self._is_host():
                return self._send(401, {'error': 'login required'})
            srv.bank.load()
            return self._send(200, srv.bank.full)
        if path == '/api/state':
            if not self._is_host():
                return self._send(401, {'error': 'login required'})
            with srv.hub.cond:
                return self._send(200, {'meta': srv.hub.meta, 'log': list(srv.hub.log), 'seq': srv.hub.seq})
        if path == '/favicon.ico':
            return self._send(204)
        if not STATIC.match(path):
            return self._send(404, 'Not found', 'text/plain; charset=utf-8')
        if path == '/questions/%s.js' % srv.bank.module:
            srv.bank.load()
            return self._send(200, srv.bank.full_js if self._is_host() else srv.bank.public_js, MIME['.js'])
        if path.startswith('/questions/') and not self._is_host():
            return self._send(404, 'Not found', 'text/plain; charset=utf-8')
        fp = os.path.normpath(os.path.join(ROOT, path.lstrip('/')))
        if not fp.startswith(ROOT) or not os.path.isfile(fp):
            return self._send(404, 'Not found', 'text/plain; charset=utf-8')
        with open(fp, 'rb') as f:
            data = f.read()
        self._send(200, data, MIME.get(os.path.splitext(fp)[1], 'application/octet-stream'))

    do_HEAD = do_GET

    # ---- live stream (Server-Sent Events)
    def _events(self, role, since=''):
        srv = self.server
        if role == 'host' and not self._is_host():
            return self._send(401, {'error': 'login required'})
        role = 'host' if role == 'host' else 'student'
        try:
            last = int(self.headers.get('Last-Event-ID') or -1)
        except ValueError:
            last = -1
        if last < 0 and since.isdigit():
            last = int(since)                      # dashboard: continue exactly where the saved log ended
        if last < 0:
            with srv.hub.cond:
                last = srv.hub.seq                 # new connection: only messages from now on
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'keep-alive')
        self.send_header('X-Accel-Buffering', 'no')
        self.end_headers()
        srv.hub.clients[role] += 1
        try:
            self.wfile.write(b'retry: 1500\n\n'); self.wfile.flush()
            while not srv.stopping:
                items, seq = srv.hub.since(last, role, 15)
                if items:
                    chunk = ''.join('id: %d\ndata: %s\n\n' % (i, t) for i, _, t in items)
                    self.wfile.write(chunk.encode('utf-8'))
                else:
                    self.wfile.write(b': keep-alive\n\n')
                last = max(last, seq)              # everything up to seq for this role has been sent
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            srv.hub.clients[role] -= 1
            self.close_connection = True

    # ---- POST
    def do_POST(self):
        srv = self.server
        path = urllib.parse.urlsplit(self.path).path
        body = self._body()
        if body is None:
            return self._send(400, {'error': 'bad request'})

        if path == '/api/send':
            msg = body if isinstance(body, dict) else {}
            t = msg.get('t')
            if not isinstance(t, str):
                return self._send(400, {'error': 'bad message'})
            if self._is_host():
                srv.hub.publish('student', msg)
                if t in HOST_LOGGED:
                    srv.hub.record(dict(msg, _host=1))
            else:
                if t not in STUDENT_TYPES:
                    return self._send(403, {'error': 'not allowed'})
                if t != 'beat':
                    srv.hub.record(msg)
                srv.hub.publish('host', msg)
            return self._send(200, {'ok': True})

        if path == '/api/login':
            token, wait, left = srv.auth.login(self._ip(), str(body.get('pin', '')))
            if token:
                return self._send(200, {'ok': True}, extra={'Set-Cookie': 'aml_host=%s; Path=/; HttpOnly; SameSite=Strict' % token})
            if wait:
                return self._send(429, {'ok': False, 'locked': int(wait + 0.999)})
            return self._send(401, {'ok': False, 'left': left})

        if not self._is_host():
            return self._send(401, {'error': 'login required'})

        if path == '/api/pin':
            cur, new = str(body.get('cur', '')), str(body.get('new', ''))
            if not srv.auth.check_pin(cur):
                return self._send(403, {'ok': False, 'error': 'Current PIN is incorrect.'})
            if not 4 <= len(new) <= 20:
                return self._send(400, {'ok': False, 'error': 'New PIN must be 4–20 characters.'})
            srv.auth.set_pin(new)
            return self._send(200, {'ok': True})

        if path == '/api/meta':
            if not body.get('code'):
                return self._send(400, {'error': 'code required'})
            srv.hub.set_meta(body)
            return self._send(200, {'ok': True})

        self._send(404, {'error': 'not found'})


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 256
    stopping = False


def main():
    ap = argparse.ArgumentParser(description='AML Quiz LAN server')
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--module', default='module1', help='question bank file name in questions/ (default module1)')
    a = ap.parse_args()

    print('\n  AML Quiz — LAN server')
    srv = Server(('0.0.0.0', a.port), Handler)
    srv.port = a.port
    srv.bank = Bank(a.module)
    srv.hub = Hub()
    srv.auth = Auth()
    if srv.hub.meta:
        print('  restored session %s  (%d saved events)' % (srv.hub.meta.get('code'), len(srv.hub.log)))
    ips = lan_ips()
    print('\n  Students open:    ' + '   or   '.join('http://%s:%d' % (ip, a.port) for ip in ips))
    print('  Instructor opens: http://%s:%d/host.html   (PIN: %s)' % (ips[0], a.port, 'changed' if 'pin_hash' in srv.auth.cfg else DEFAULT_PIN))
    print('  On this laptop:   http://localhost:%d/host.html' % a.port)
    print('\n  Keep this window open during the quiz.  Press Ctrl+C to stop.\n')
    try:
        srv.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        print('\n  Stopping…  (results are saved in the data folder)')
    finally:
        srv.stopping = True
        with srv.hub.cond:
            srv.hub.cond.notify_all()
        srv.server_close()


if __name__ == '__main__':
    main()
