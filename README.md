# Prism

A frameless, always-on-top pill that expands into a claude.ai panel styled
dark glass HUD. Click the pill (or `Ctrl+\`) to expand/collapse.
`Ctrl+Shift+H` hides/shows the whole thing. It uses your real claude,gemini,etc login,
so you get whatever plan and message limits your account already has there's
no separate "free API" here (see note below).

## Multiple models

Click the model name on the pill to switch between Claude, ChatGPT, Gemini,
and DeepSeek. Each one loads in its own isolated session, so logging into one
doesn't affect the others you'll need to log into each the first time you
select it.

## Screenshot → chat

`Ctrl+Shift+S` (or the 📷 button on the pill) grabs a screenshot of your
primary screen and copies it to the clipboard, then tries to paste it
straight into whichever chat is currently active. If your cursor was already
in the message box, it lands automatically; otherwise it's sitting on your
clipboard for a manual `Ctrl+V`. This uses your normal logged-in web chat
there's no background AI call happening on its own, you still type your
question and hit send yourself. Currently captures the primary display only.

## Screen-share invisibility

`win.setContentProtection(true)` in `main.js` is the load-bearing line. On
Windows it applies `WDA_EXCLUDEFROMCAPTURE`, so the window renders on your
screen normally but is excluded from screen shares, recordings, and
screenshots taken via the standard capture APIs (Zoom, Teams, OBS, Windows
Snipping Tool, etc.). It requires Windows 10 version 2004+ or later.

**Caveat to know going in:** this is a Windows-level flag, not encryption 
it's the same mechanism password managers and some meeting apps use to hide
sensitive fields, but a small number of capture tools that grab pixels via
non-standard methods (e.g. some GPU-level capture, or a phone pointed at your
monitor) can bypass it. Don't rely on it in a setting where being caught would
have serious consequences.

## Setup (on your Windows machine this won't build from a Linux sandbox)

```powershell
npm install
npm start        # run in dev mode
```

## Build a distributable .exe

```powershell
npm run dist
```
Output lands in `dist/`. First run of `electron-builder` will download some
Windows build tools; it needs an internet connection.

## Notes / honesty about limits

- This wraps the real claude.ai in an Electron `<webview>` it is **not**
  a separate free API. You're using your normal claude.ai session and its
  normal rate limits.
- Login persists via the `persist:claude-overlay` session partition, so you
  won't need to re-log-in every launch.
- If you want programmatic (non-browser) access instead, that requires an
  Anthropic API key and is billed per token happy to wire that up as an
  alternative mode if useful.
- No auto-updater, no code signing configured Windows SmartScreen may warn
  on first run of an unsigned build; that's normal for a personal app.
