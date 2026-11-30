const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('gatoApi', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  chooseLogTarget: (mode) => ipcRenderer.invoke('config:choose-log-target', mode),
  setMuted: (muted) => ipcRenderer.invoke('config:set-muted', muted),
  setLastMinutes: (minutes) => ipcRenderer.invoke('config:set-last-minutes', minutes),
  setTheme: (theme) => ipcRenderer.invoke('config:set-theme', theme),
  setToggleShortcut: (accelerator) => ipcRenderer.invoke('config:set-toggle-shortcut', accelerator),
  recordCompletedFocus: () => ipcRenderer.invoke('stats:record-completed-focus'),
  appendSessionLog: (session) => ipcRenderer.invoke('log:append-session', session),
  shakeWindow: () => ipcRenderer.invoke('window:shake'),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  startDrag: () => ipcRenderer.send('window:drag-start'),
  dragMove: () => ipcRenderer.send('window:drag-move'),
  endDrag: () => ipcRenderer.send('window:drag-end'),
  showContextMenu: () => ipcRenderer.send('window:context-menu'),
  quit: () => ipcRenderer.send('app:quit'),
  onConfigUpdated: (callback) => subscribe('config:updated', callback),

  // Mini-widget <-> Flyout coordination
  notifyCrtHover: (hovered, state) => ipcRenderer.send('widget:crt-hover', { hovered, state }),
  notifyCrtClick: (state) => ipcRenderer.send('widget:crt-click', { state }),
  sendFlyoutState: (snapshot) => ipcRenderer.send('flyout:state', snapshot),
  onFlyoutAction: (callback) => subscribe('flyout:action', callback),
  onOpenShortcutModal: (callback) => subscribe('ui:open-shortcut-modal', callback),

  // Bridge coordination with Typewriter
  sendBridgeEvent: (eventName, payload) => ipcRenderer.send('bridge:emit', { eventName, payload }),
  onBridgeCommand: (callback) => subscribe('bridge:command', callback),

  // Flyout window controls
  notifyFlyoutHover: (hovered) => ipcRenderer.send('flyout:hover', hovered),
  setFlyoutInputLock: (locked) => ipcRenderer.send('flyout:input-lock', locked),
  closeFlyout: () => ipcRenderer.send('flyout:close'),
  sendFlyoutAction: (action) => ipcRenderer.send('flyout:action', action),
  onFlyoutState: (callback) => subscribe('flyout:state', callback)
});
