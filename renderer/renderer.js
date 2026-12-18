const pill = document.getElementById('pill');
const panel = document.getElementById('panel');
const closeBtn = document.getElementById('close-btn');
const screenshotBtn = document.getElementById('screenshot-btn');
const toast = document.getElementById('toast');
const webviewContainer = document.getElementById('webview-container');

const modelSelect = document.getElementById('model-select');
const modelBtn = document.getElementById('model-btn');
const modelMenu = document.getElementById('model-menu');
const modelLabel = document.getElementById('model-label');

const MODELS = [
  { id: 'claude',   name: 'Claude',   url: 'https://claude.ai',        color: '#6E8AFF' },
  { id: 'chatgpt',  name: 'ChatGPT',  url: 'https://chat.openai.com',  color: '#74AA9C' },
  { id: 'gemini',   name: 'Gemini',   url: 'https://gemini.google.com', color: '#8AB4F8' },
];

let activeModel = MODELS[0].id;
const webviews = {}; // id -> <webview> element, created lazily on first select

// Build the dropdown menu
MODELS.forEach((model) => {
  const option = document.createElement('div');
  option.className = 'model-option';
  option.dataset.id = model.id;
  if (model.id === activeModel) option.classList.add('active');

  const dot = document.createElement('span');
  dot.className = 'model-dot';
  dot.style.background = model.color;

  const label = document.createElement('span');
  label.textContent = model.name;
  label.className = 'model-option-label';

  const logoutIcon = document.createElement('span');
  logoutIcon.className = 'model-logout-icon';
  logoutIcon.textContent = '⎋';
  logoutIcon.title = `Log out of ${model.name}`;
  logoutIcon.addEventListener('click', (e) => {
    e.stopPropagation();
    window.overlay.logoutModel(model.id);
  });

  option.appendChild(dot);
  option.appendChild(label);
  option.appendChild(logoutIcon);
  option.addEventListener('click', (e) => {
    e.stopPropagation();
    selectModel(model.id);
    closeMenu();
  });

  modelMenu.appendChild(option);
});

// Footer row: log out of every service at once
const logoutAllRow = document.createElement('div');
logoutAllRow.id = 'logout-all-row';
logoutAllRow.textContent = 'Log out of all';
logoutAllRow.addEventListener('click', (e) => {
  e.stopPropagation();
  window.overlay.logoutAll();
});
modelMenu.appendChild(logoutAllRow);

function getOrCreateWebview(id) {
  if (webviews[id]) return webviews[id];

  const model = MODELS.find((m) => m.id === id);
  const webview = document.createElement('webview');
  webview.className = 'ai-webview';
  webview.setAttribute('src', model.url);
  webview.setAttribute('partition', `persist:overlay-${id}`);
  webviewContainer.appendChild(webview);
  webviews[id] = webview;
  return webview;
}

function selectModel(id) {
  activeModel = id;
  const model = MODELS.find((m) => m.id === id);
  modelLabel.textContent = model.name;

  // Update active state in menu
  document.querySelectorAll('.model-option').forEach((opt) => {
    opt.classList.toggle('active', opt.dataset.id === id);
  });

  // Show the selected webview, hide the rest (lazy-create on first show)
  Object.values(webviews).forEach((wv) => wv.classList.remove('active'));
  const target = getOrCreateWebview(id);
  target.classList.add('active');
}

const menuBackdrop = document.getElementById('menu-backdrop');

function toggleMenu() {
  modelSelect.classList.toggle('open');
  const isOpen = modelSelect.classList.contains('open');
  setWebviewsHidden(isOpen);
  menuBackdrop.classList.toggle('visible', isOpen);
}

function closeMenu() {
  modelSelect.classList.remove('open');
  setWebviewsHidden(false);
  menuBackdrop.classList.remove('visible');
}

// webview tags render as a separate native layer in Electron and ignore
// normal CSS z-index/stacking, so the only reliable way to put something
// visually "above" one is to hide it while that something is showing.
function setWebviewsHidden(hidden) {
  Object.values(webviews).forEach((wv) => {
    wv.style.visibility = hidden ? 'hidden' : 'visible';
    wv.style.pointerEvents = hidden ? 'none' : 'auto';
  });
}

modelBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleMenu();
});

// The backdrop (not a document-wide click listener) catches "click away to
// close" — clicks inside a <webview>'s actual page content never bubble up
// to the host document, so a document listener alone can leave the dropdown
// state stuck. The backdrop only exists while the menu is open, sits above
// the (hidden) webview, and reliably closes the menu on the first outside
// click no matter where that click lands.
menuBackdrop.addEventListener('click', () => closeMenu());

pill.addEventListener('click', (e) => {
  if (e.target === closeBtn) return;
  if (modelSelect.contains(e.target)) return; // dropdown handles its own clicks
  if (didDrag) return; // don't treat the end of a drag as a click-to-expand
  window.overlay.toggleExpanded();
});

// --- Manual dragging ---
// Native -webkit-app-region: drag was removed from #pill because it
// conflicts with the dynamic click-through this window relies on (see
// main.js). Instead we track the drag ourselves with plain mouse events.
let isDragging = false;
let didDrag = false;
let dragStartScreen = null;
const DRAG_THRESHOLD = 4; // px — below this, treat it as a click, not a drag

pill.addEventListener('mousedown', (e) => {
  if (e.target.closest('.no-drag')) return; // don't start a drag from buttons/dropdown
  isDragging = true;
  didDrag = false;
  dragStartScreen = { x: e.screenX, y: e.screenY };
  window.overlay.dragStart(e.screenX, e.screenY);
});

document.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  if (!didDrag) {
    const dx = e.screenX - dragStartScreen.x;
    const dy = e.screenY - dragStartScreen.y;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD) didDrag = true;
  }
  window.overlay.dragMove(e.screenX, e.screenY);
});

document.addEventListener('mouseup', () => {
  if (!isDragging) return;
  isDragging = false;
  window.overlay.dragEnd();
  // Let the click handler above see didDrag on this same tick, then reset.
  setTimeout(() => { didDrag = false; }, 0);
});

closeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  window.overlay.closeApp();
});

screenshotBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  window.overlay.captureScreenshot();
});

let toastTimer = null;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 1800);
}

window.overlay.onScreenshotCaptured(() => {
  // The screenshot is already on the system clipboard at this point (done
  // in main.js). We try to paste it straight into whatever's currently
  // focused in the active chat — if the person had already clicked into
  // the message box, this lands it directly. If not, it's still sitting
  // on the clipboard for a manual Ctrl+V.
  const activeWebview = webviews[activeModel];
  if (activeWebview) {
    activeWebview.focus();
    try {
      activeWebview.paste();
    } catch (err) {
      // paste() can throw if nothing is focused yet inside the guest page —
      // the image is still on the clipboard either way.
    }
  }
  showToast('Screenshot copied — press Ctrl+V if it didn\'t land');
});

window.overlay.onLoggedOut((id) => {
  if (id === 'all') {
    Object.entries(webviews).forEach(([modelId, wv]) => {
      const model = MODELS.find((m) => m.id === modelId);
      wv.loadURL(model.url);
    });
    showToast('Logged out of all models');
  } else {
    const wv = webviews[id];
    const model = MODELS.find((m) => m.id === id);
    if (wv) wv.loadURL(model.url);
    showToast(`Logged out of ${model.name}`);
  }
});

window.overlay.onExpandedChanged((expanded) => {
  if (expanded) panel.classList.add('open');
  else panel.classList.remove('open');
});

// Load Claude by default as soon as the panel is first shown
selectModel(activeModel);

// --- Click-through for the transparent space around the visible UI ---
// The OS window now stays pinned at a fixed, large footprint at all times
// (see main.js) to avoid native-resize flicker. That means most of it is
// empty, transparent space that would otherwise swallow clicks meant for
// whatever's underneath (desktop, other apps). We track the cursor and only
// let the window accept clicks while it's actually over visible UI.
let lastInteractive = null;

function pointInRect(x, y, rect) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function updatePassThrough(x, y) {
  const rects = [pill.getBoundingClientRect()];
  if (panel.classList.contains('open')) rects.push(panel.getBoundingClientRect());
  if (menuBackdrop.classList.contains('visible')) rects.push(menuBackdrop.getBoundingClientRect());
  if (toast.classList.contains('visible')) rects.push(toast.getBoundingClientRect());

  const interactive = rects.some((r) => pointInRect(x, y, r));
  if (interactive !== lastInteractive) {
    lastInteractive = interactive;
    window.overlay.setIgnoreMouseEvents(!interactive);
  }
}

document.addEventListener('mousemove', (e) => updatePassThrough(e.clientX, e.clientY));
document.addEventListener('mouseleave', () => {
  lastInteractive = false;
  window.overlay.setIgnoreMouseEvents(true);
});
