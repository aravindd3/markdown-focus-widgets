const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('typewriterApi', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  chooseRecordsDir: () => ipcRenderer.invoke('config:choose-records-dir'),
  setTheme: (theme) => ipcRenderer.invoke('config:set-theme', theme),
  setMuted: (muted) => ipcRenderer.invoke('config:set-muted', muted),
  setToggleShortcut: (accelerator) => ipcRenderer.invoke('config:set-toggle-shortcut', accelerator),
  hideWindow: () => ipcRenderer.invoke('window:hide'),

  getPathForDroppedFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  openPlanDialog: () => ipcRenderer.invoke('plan:open-dialog'),
  listRecentPlans: () => ipcRenderer.invoke('plan:list-recent'),
  loadStoredPlan: (planPath) => ipcRenderer.invoke('plan:load-stored', planPath),
  importPlanFile: (sourcePath) => ipcRenderer.invoke('plan:import-file', sourcePath),
  importPlanText: (markdownText, options = {}) =>
    ipcRenderer.invoke('plan:import-text', { text: markdownText, ...options }),
  restoreActivePlan: () => ipcRenderer.invoke('plan:restore-active'),
  reloadActivePlan: () => ipcRenderer.invoke('plan:reload-active'),
  toggleTask: (planPath, index, checked) =>
    ipcRenderer.invoke('plan:toggle-task', { planPath, index, checked }),
  appendTask: (planPath, text, options = {}) =>
    ipcRenderer.invoke('plan:append-task', { planPath, text, ...options }),
  reorderTask: (planPath, fromIndex, toIndex) =>
    ipcRenderer.invoke('plan:reorder-task', { planPath, fromIndex, toIndex }),
  editTask: (planPath, index, text) =>
    ipcRenderer.invoke('plan:edit-task', { planPath, index, text }),
  deleteTask: (planPath, index) =>
    ipcRenderer.invoke('plan:delete-task', { planPath, index }),
  restoreDeletedTask: (planPath, deletedTask) =>
    ipcRenderer.invoke('plan:restore-deleted-task', { planPath, deletedTask }),
  completePlan: (planPath, note) => ipcRenderer.invoke('plan:complete', { planPath, note }),
  abortPlan: (planPath, action) => ipcRenderer.invoke('plan:abort', { planPath, action }),

  getGatoStatus: () => ipcRenderer.invoke('gato:get-status'),
  openGato: () => ipcRenderer.invoke('gato:open'),
  endGatoEarly: (action) => ipcRenderer.invoke('gato:end-early', { action }),
  focusTaskInGato: (payload) => ipcRenderer.invoke('gato:focus-task', payload),

  setMode: (mode) => ipcRenderer.invoke('window:set-mode', mode),
  shakeWindow: () => ipcRenderer.invoke('window:shake'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:set-ignore-mouse', Boolean(ignore)),
  copyText: (text) => ipcRenderer.invoke('clipboard:copy-text', text),
  startDrag: () => ipcRenderer.send('window:drag-start'),
  dragMove: () => ipcRenderer.send('window:drag-move'),
  endDrag: () => ipcRenderer.send('window:drag-end'),
  showContextMenu: () => ipcRenderer.send('window:context-menu'),
  quit: () => ipcRenderer.send('app:quit'),

  onConfigUpdated: (callback) => subscribe('config:updated', callback),
  onPlanLoaded: (callback) => subscribe('plan:loaded', callback),
  onPlanReloaded: (callback) => subscribe('plan:reloaded', callback),
  onStartNewPlan: (callback) => subscribe('ui:new-plan', callback),
  onOpenShortcutModal: (callback) => subscribe('ui:open-shortcut-modal', callback),
  onGatoStatus: (callback) => subscribe('gato:status', callback),
  onGatoSessionCompleted: (callback) => subscribe('gato:session-completed', callback),
  onSmokeState: (callback) => subscribe('smoke:state', callback)
});
