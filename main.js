const { app, BrowserWindow, globalShortcut, ipcMain, screen, desktopCapturer, clipboard, session } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const MODEL_IDS = ['claude', 'chatgpt', 'gemini'];

let win;
let lockWin;
let unlocked = false;
let expanded = false;
let overlayHidden = false;
let dragAnchor = null; // { winX, winY, mouseX, mouseY } while a manual drag is in progress

// --- Password gate -----------------------------------------------------
// We store only a scrypt hash + random salt, never the password itself, in
// a small JSON file in the app's userData dir. On first launch there is no
// file, so the lock screen runs in "create" mode and sets one; afterwards it
// runs in "enter" mode and verifies. To reset a forgotten password, delete
// this file (its path is logged below) and relaunch.
const LOCK_FILE = path.join(app.getPath('userData'), 'lock.json');

// A short, escalating delay on wrong guesses slows brute-forcing. scrypt is
// already deliberately slow; this just adds to it after repeated failures.
let failedAttempts = 0;

function hasPassword() {
  try {
    const data = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
    return Boolean(data && data.salt && data.hash);
  } catch {
    return false;
  }
}

function setPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  fs.writeFileSync(LOCK_FILE, JSON.stringify({ salt, hash }), { mode: 0o600 });
}

function verifyPassword(password) {
  try {
    const { salt, hash } = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
    const attempt = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, 'hex');
    // Constant-time compare so a wrong guess can't be timed.
    return attempt.length === stored.length && crypto.timingSafeEqual(attempt, stored);
  } catch {
    return false;
  }
}

// --- Kill switch -------------------------------------------------------
// A global panic hotkey (Ctrl+Shift+Q) that clears the clipboard — in case a
// screenshot is still sitting on it — and quits immediately. Works from the
// lock screen too, so you can always bail out.
function panicQuit() {
  try { clipboard.clear(); } catch {}
  app.quit();
}

const PILL_Y = 24;
const BOTTOM_MARGIN = 24;

function createWindow() {
  const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;

  // The window is pinned at its maximum footprint permanently — expanding,
  // collapsing, and opening the dropdown are all pure CSS transitions inside
  // it, never a native OS resize. On Windows, BrowserWindow.setSize's
  // `animate` option is a no-op (macOS-only), so every native resize of a
  // transparent frameless window is an instant repaint — that's what was
  // causing the flicker. Avoiding native resizes entirely removes it.
  const windowWidth = Math.min(480, Math.round(screenW * 0.32));
  const windowHeight = screenH - PILL_Y - BOTTOM_MARGIN;

  win = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    x: Math.round((screenW - windowWidth) / 2),
    y: PILL_Y,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    icon: path.join(__dirname, 'renderer', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // This is the key line: on Windows this sets WDA_EXCLUDEFROMCAPTURE so the
  // window is invisible to screen shares / recordings, but still visible to you.
  win.setContentProtection(true);

  // Since the window now permanently covers a much larger area than just the
  // visible pill/panel, most of it is empty transparent space. Without this,
  // that space would swallow clicks meant for whatever's underneath it (your
  // desktop, other apps). The renderer tracks the cursor and tells us via
  // IPC whenever it's over real UI vs. empty space, and we toggle
  // pass-through accordingly — starts as fully click-through by default.
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.on('closed', () => {
    win = null;
  });
}

function toggleExpanded() {
  if (!win) return;
  expanded = !expanded;
  win.webContents.send('expanded-changed', expanded);
}

function toggleVisible() {
  if (!win) return;
  overlayHidden = !overlayHidden;

  // Fading opacity instead of win.hide()/win.show() avoids the native
  // show/hide repaint, which was the other source of visible flicker.
  win.setOpacity(overlayHidden ? 0 : 1);

  // Force pass-through while hidden so an invisible window can never block
  // clicks to whatever's underneath it. The renderer re-establishes correct
  // interactivity itself the moment the mouse actually moves over the UI
  // again after being shown.
  win.setIgnoreMouseEvents(true, { forward: true });
}

async function captureAndInsertScreenshot() {
  if (!win) return;

  // Bring the chat into view so the person can see the image land.
  if (!expanded) toggleExpanded();

  const display = screen.getPrimaryDisplay();
  const scaleFactor = display.scaleFactor || 1;
  const { width, height } = display.size;

  // Note: this grabs the primary display only. On a multi-monitor setup,
  // extend this to pick the source matching the display under the cursor.
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * scaleFactor),
      height: Math.round(height * scaleFactor),
    },
  });

  const source = sources[0];
  if (!source || source.thumbnail.isEmpty()) return;

  // Our own overlay window is excluded from this too, via the same
  // setContentProtection(true) flag set in createWindow() — the pill/panel
  // won't show up in the screenshot either.
  clipboard.writeImage(source.thumbnail);

  win.webContents.send('screenshot-captured');
}

async function logoutModel(id) {
  const ses = session.fromPartition(`persist:overlay-${id}`);
  await ses.clearStorageData();
  return id;
}

async function logoutAllModels() {
  await Promise.all(MODEL_IDS.map(logoutModel));
}

function createLockWindow() {
  lockWin = new BrowserWindow({
    width: 340,
    height: 220,
    frame: false,
    resizable: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    center: true,
    icon: path.join(__dirname, 'renderer', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Keep the password screen out of screen shares too, same as the overlay.
  lockWin.setContentProtection(true);
  lockWin.loadFile(path.join(__dirname, 'renderer', 'lock.html'));
  lockWin.on('closed', () => { lockWin = null; });
}

function registerOverlayShortcuts() {
  // Global hotkeys — work even when the overlay isn't focused
  globalShortcut.register('Control+\\', toggleExpanded);
  globalShortcut.register('Control+Shift+H', toggleVisible);
  globalShortcut.register('Control+Shift+S', captureAndInsertScreenshot);
}

app.whenReady().then(() => {
  // Kill switch is always live, including at the lock screen.
  globalShortcut.register('Control+Shift+Q', panicQuit);

  // Gate the app behind the password screen before anything loads.
  console.log('[Prism] lock file:', LOCK_FILE);
  createLockWindow();

  // Lock screen asks whether a password already exists (enter vs create).
  ipcMain.handle('lock:status', () => ({ hasPassword: hasPassword() }));

  // Verify or set the password. On success, swap the lock screen for the
  // overlay and arm the overlay hotkeys.
  ipcMain.handle('lock:submit', async (_event, { mode, password }) => {
    if (!password) return { ok: false, error: 'empty' };

    if (mode === 'create') {
      setPassword(password);
    } else {
      // Escalating delay after failures, capped so a typo isn't punished hard.
      if (failedAttempts > 0) {
        await new Promise((r) => setTimeout(r, Math.min(failedAttempts * 500, 3000)));
      }
      if (!verifyPassword(password)) {
        failedAttempts += 1;
        return { ok: false, error: 'wrong' };
      }
    }

    failedAttempts = 0;
    unlocked = true;
    createWindow();
    registerOverlayShortcuts();
    if (lockWin) lockWin.close();
    return { ok: true };
  });

  ipcMain.on('toggle-expanded', toggleExpanded);
  ipcMain.on('capture-screenshot', captureAndInsertScreenshot);
  ipcMain.on('close-app', () => app.quit());

  ipcMain.on('set-ignore-mouse-events', (_event, ignore) => {
    if (!win || overlayHidden) return;
    win.setIgnoreMouseEvents(ignore, { forward: true });
  });

  // Manual drag handling. Native -webkit-app-region: drag doesn't reliably
  // coexist with a window that also toggles setIgnoreMouseEvents on Windows —
  // the OS's non-client drag path and the layered/click-through window state
  // conflict, so dragging the pill silently stopped working. Tracking the
  // drag ourselves with plain mouse events sidesteps that entirely.
  ipcMain.on('drag-start', (_event, { mouseX, mouseY }) => {
    if (!win) return;
    const [winX, winY] = win.getPosition();
    dragAnchor = { winX, winY, mouseX, mouseY };
  });

  ipcMain.on('drag-move', (_event, { mouseX, mouseY }) => {
    if (!win || !dragAnchor) return;
    const dx = mouseX - dragAnchor.mouseX;
    const dy = mouseY - dragAnchor.mouseY;
    win.setPosition(dragAnchor.winX + dx, dragAnchor.winY + dy);
  });

  ipcMain.on('drag-end', () => {
    dragAnchor = null;
  });

  ipcMain.on('logout-model', async (_event, id) => {
    await logoutModel(id);
    win.webContents.send('logged-out', id);
  });

  ipcMain.on('logout-all', async () => {
    await logoutAllModels();
    win.webContents.send('logged-out', 'all');
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
