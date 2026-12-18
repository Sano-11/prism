const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lock', {
  getStatus: () => ipcRenderer.invoke('lock:status'),
  submit: (mode, password) => ipcRenderer.invoke('lock:submit', { mode, password }),
});

contextBridge.exposeInMainWorld('overlay', {
  toggleExpanded: () => ipcRenderer.send('toggle-expanded'),
  closeApp: () => ipcRenderer.send('close-app'),
  captureScreenshot: () => ipcRenderer.send('capture-screenshot'),
  logoutModel: (id) => ipcRenderer.send('logout-model', id),
  logoutAll: () => ipcRenderer.send('logout-all'),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('set-ignore-mouse-events', ignore),
  dragStart: (mouseX, mouseY) => ipcRenderer.send('drag-start', { mouseX, mouseY }),
  dragMove: (mouseX, mouseY) => ipcRenderer.send('drag-move', { mouseX, mouseY }),
  dragEnd: () => ipcRenderer.send('drag-end'),
  onExpandedChanged: (callback) => {
    ipcRenderer.on('expanded-changed', (_event, expanded) => callback(expanded));
  },
  onScreenshotCaptured: (callback) => {
    ipcRenderer.on('screenshot-captured', () => callback());
  },
  onLoggedOut: (callback) => {
    ipcRenderer.on('logged-out', (_event, id) => callback(id));
  },
});
