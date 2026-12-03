# AML Quiz — Offline Classroom Quiz Platform

A quiz website for **Advanced Machine Learning (AI351)**, made to run in a computer lab of about 70 students **without internet**.
The instructor's laptop runs a small server, and every lab PC opens the quiz in a normal web browser.

Current content: **Module 1 — Generative Models for Discrete Data** (108 questions).

---

## Features

**For students**
- Join with name, USN and a 4-digit session code (fields are checked as you type).
- Every student gets a **different, topic-balanced set** of questions in a **different order**; answer options are shuffled too.
- Timer per question (default 15 s), answers lock on Submit, no going back.
- Quiz Room waiting screen with live count of joined students.
- Full-screen quiz, name + USN watermark, copy / screenshot / shortcut blocking.
- Leaving the window gives a warning; after **3 warnings** the quiz **freezes** until the instructor unlocks it.
- Refresh or crash → open the page again and **continue where you left off**.
- Score at the end and an **answer review with explanations** after the instructor ends the quiz.
- Light and dark theme.

**For the instructor**
- PIN-protected dashboard (3 wrong tries → 30 s lock, idle auto-lock).
- Settings: questions per student, seconds per question, show score, allow answer review.
- Type your own **rules for students** — they appear live on every student screen.
- Live leaderboard, topic accuracy, score distribution, hardest questions, activity feed.
- Pause / resume everyone, send messages, unfreeze students, allow re-entry.
- Projector leaderboard (top-10 podium).
- Export results to **Excel (.xlsx)** or **CSV** (Results, Question Analysis, Responses, Session sheets).
- "Simulate class" button adds 70 fake students for demos.

**Server (LAN mode)**
- Python standard library only — **nothing to install** except Python itself.
- The **answer key stays on the instructor's laptop**; students' browsers never receive it.
- PIN is checked on the server; students cannot open the dashboard or send instructor commands.
- Every answer is saved to `data/`. Refreshing the dashboard, closing the browser or restarting the server loses nothing.
- Tested with 70 simulated lab PCs.

---

## Folder structure

```
aml-quiz/
├── index.html            Student page (join, Quiz Room, quiz, result, review)
├── host.html             Instructor page (login, dashboard, export, leaderboard)
├── css/style.css         All styling, light + dark themes
├── js/core.js            Shared code: settings, icons, network, theme, background
├── js/student.js         Student logic
├── js/host.js            Instructor logic
├── bg-dotgrid.js         Animated dot background (join + login pages)
├── questions/module1.js  Question bank for Module 1
├── server.py             LAN server
├── server-mode.js        Switches the pages into server mode (replaced by server.py)
├── start-server.bat      Double-click to start the server on Windows
├── HOW-TO-RUN.txt        Short run instructions
└── data/                 Created by the server: saved sessions + changed PIN
```

---

## Requirements

- **Instructor laptop:** Windows / macOS / Linux with **Python 3.8+** (python.org — tick *"Add Python to PATH"* on Windows).
- **Student devices:** any modern browser (Chrome, Edge, Firefox, Samsung Internet on a smart TV, phone browsers).
- All devices on the **same network** (lab LAN or Wi-Fi). No internet needed.

---

## Running in the lab (server mode)

1. Connect the laptop and the lab PCs to the same network.
2. On Windows, set the network to **Private**: *Settings → Network & internet → Wi-Fi / Ethernet → Network profile type → Private*.
3. Double-click **`start-server.bat`** (or run `python server.py`).
   If Windows Firewall asks, click **Allow** for *Private networks*.
4. The server window shows the addresses:
   ```
   Students open:    http://192.168.1.5:8000
   Instructor opens: http://192.168.1.5:8000/host.html   (PIN: aml2026)
   On this laptop:   http://localhost:8000/host.html
   ```
5. Instructor: open the instructor address, log in, show the **session code** on the projector.
6. Students: type the student address in the browser and join.
7. Press **Start quiz**. When done press **End quiz**, then **Excel** to download the marks.
8. Keep the server window open until results are exported.

> Use the address that starts with `192.168…` or `10.…` and ends with `:8000`.
> **`127.0.0.1:5500`** (VS Code Live Server) only works on the laptop itself and is **not** the server.

Options:
```
python server.py --port 8080          # different port
python server.py --module module2     # different question bank
```

---

## Quick test with one other device (TV / phone)

1. Start the server on the laptop as above.
2. On the laptop open `localhost:8000/host.html` and log in.
3. On the TV (*Internet* app) or phone browser, type the **Students open** address, e.g. `192.168.1.5:8000`.
4. Join with the session code, then press **Start quiz** on the laptop.

Notes for smart TVs: use the remote's pointer to click answers; the Back / Home buttons count as leaving the quiz window.

---

## Demo on one computer (no server)

Open `host.html` and `index.html` in **two tabs of the same browser** (double-click, or VS Code *Open with Live Server*).
Live results work between the tabs only. Use **Simulate class** to show a full class.

---

## Settings you can change

In `js/core.js` → `CONFIG`:

| Setting | Default | Meaning |
|---|---|---|
| `hostPin` | `aml2026` | Default instructor PIN (offline demo mode) |
| `usnPattern` | `1CI22AI045` style | USN format check |
| `maxLeaves` | `3` | Warnings before the quiz freezes |
| `hostIdleMinutes` | `10` | Dashboard auto-lock (0 = off) |
| `defaultPerStudent` | `30` | Questions per student |
| `defaultSeconds` | `15` | Seconds per question |
| `startCountdown` | `5` | Countdown in the Quiz Room after Start |
| `dotGrid` | — | Look of the dot background |

Questions per student, seconds, score/review visibility and the instructor's rules can also be changed on the dashboard before starting.

**Changing the PIN:** dashboard → key button. In server mode the new PIN is stored in `data/config.json`.
**Forgot the PIN:** stop the server, delete `data/config.json`, start again (PIN returns to `aml2026`).

---

## Adding a new module

1. Copy `questions/module1.js` to `questions/module2.js`.
2. Change `"id"`, `"title"` and the line `window.QUIZ_BANKS.module1` to `module2`.
3. Replace the topics and questions. Each question:
   ```json
   {"id": "M2-001", "topic": "key", "d": 1,
    "q": "Question text (HTML like <sub>, <sup> allowed)",
    "o": ["option A", "option B", "option C", "option D"],
    "a": 0, "e": "Short explanation shown in the review"}
   ```
   `d` = difficulty 1–3, `a` = index of the correct option. Keep the file valid JSON between `/*BANK-START*/` and `/*BANK-END*/`.
4. In `js/core.js` set `module: 'module2'`, update `<script src="questions/module1.js">` in `index.html` and `host.html`, and start the server with `python server.py --module module2`.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Server window closes immediately | Python not installed or not in PATH. Install Python 3 and tick *Add to PATH*. |
| Student device can't open the page | Check the IP with `ipconfig` (IPv4 under *Wi-Fi*), network set to **Private**, firewall allowed, same Wi-Fi (not a guest network), router "AP / client isolation" off. Try the address on a phone first. |
| "No host found for code" | The dashboard must be open and logged in, and the code typed correctly. |
| Red "connection lost" bar on a student | Wi-Fi dropped or server stopped — it reconnects automatically; answers are kept. |
| Dashboard closed / refreshed by mistake | Open it again and log in — everything is restored from `data/`. |
| Student frozen by mistake | Dashboard → **Unfreeze** next to the student. |
| Student's browser crashed | Reopen the page with the same name, USN and code — they continue. If shown as *offline*, use **Re-entry**. |
| Port 8000 already in use | `python server.py --port 8080` and use `:8080` in the addresses. |

---

## Notes

- A web page cannot fully stop a student from pressing Esc or switching windows — it detects and reports it. For a locked-down lab, start the browser in kiosk mode:
  `msedge --kiosk http://<laptop-ip>:8000 --edge-kiosk-type=fullscreen`
- In the offline demo mode the answer key is inside the page; use server mode for real tests.
- Theme switch adapted from Uiverse.io (witer33).
