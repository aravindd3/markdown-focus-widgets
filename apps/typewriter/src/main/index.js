const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, clipboard, dialog, globalShortcut, ipcMain, nativeImage, screen } = require('electron');
const { createBridgeClient, getBridgeFilePath } = require('./bridge-client');
const { VALID_THEMES, loadConfig, saveConfig } = require('./config-store');
const { resolveGatoLaunchTarget } = require('./gato-launch');
const {
  appendTaskToStoredPlan,
  deleteTaskFromStoredPlan,
  discardStoredPlan,
  editTaskInStoredPlan,
  importPlanFromFile,
  importPlanFromText,
  incrementTaskPomodoro,
  listRecentPlans,
  loadPlanFromStoredPath,
  reorderTaskInStoredPlan,
  restoreDeletedTaskInStoredPlan,
  saveSessionNoteToPlan,
  togglePlanTask
} = require('./plan-storage');
const { normalizeTypedPlanInput } = require('./markdown-plan');
const {
  FOCUSED_HEIGHT,
  WINDOW_WIDTH,
  applyMagneticDrag,
  applyMagneticRelease,
  computeModeResizeBounds,
  getDefaultWindowPosition,
  getTargetWindowSize
} = require('./window-bounds');

let mainWindow = null;
let bridgeClient = null;
let tray = null;
let configPath = '';
let config = null;
let currentMode = 'focused';
let dragState = null;
let dragTimer = null;
let shakeTimer = null;
let snapGlideTimer = null;
const handledCompletedSessionIds = new Set();

function isPointVisibleOnAnyDisplay(bounds) {
  if (!bounds) {
    return false;
  }
  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const area = display.workArea;
    return (
      bounds.x + WINDOW_WIDTH > area.x + 48 &&
      bounds.x < area.x + area.width - 48 &&
      bounds.y + FOCUSED_HEIGHT > area.y + 48 &&
      bounds.y < area.y + area.height - 48
    );
  });
}

function persistConfig(nextConfig, { syncBridge = true } = {}) {
  const prevTheme = config?.theme;
  config = saveConfig(configPath, nextConfig);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('config:updated', config);
  }
  if (syncBridge && bridgeClient && config.theme !== prevTheme) {
    bridgeClient
      .sendCommand({ type: 'set-theme', theme: config.theme }, { autoLaunch: false })
      .catch(() => {});
  }
  updateTrayMenu();
  return config;
}

function getAppIconPath() {
  const icoPath = path.join(__dirname, '../../assets/icon.ico');
  const pngPath = path.join(__dirname, '../../assets/icon.png');
  if (process.platform === 'win32' && fs.existsSync(icoPath)) {
    return icoPath;
  }
  return fs.existsSync(pngPath) ? pngPath : undefined;
}

function getTrayIconPath() {
  const trayPath = path.join(__dirname, '../../assets/tray.png');
  if (fs.existsSync(trayPath)) {
    return trayPath;
  }
  return getAppIconPath();
}

function isOpenAtLoginEnabled() {
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch {
    return false;
  }
}

function setOpenAtLogin(enabled) {
  try {
    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    } else {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        path: process.execPath,
        args: [app.getAppPath()]
      });
    }
  } catch (err) {
    console.error('Failed updating login item settings:', err);
  }
  updateTrayMenu();
}

function buildTrayMenu() {
  const visible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  const shortcutLabel = config?.toggleShortcut || 'Ctrl+Alt+T';
  return Menu.buildFromTemplate([
    {
      label: visible ? `Hide Typewriter (${shortcutLabel})` : `Show Typewriter (${shortcutLabel})`,
      click: () => toggleWindowVisibility()
    },
    {
      label: 'Open Gatodoro',
      click: () => {
        if (bridgeClient) {
          bridgeClient.openGato({ autoLaunch: true }).catch(() => {
            launchGatoProcess();
          });
        } else {
          launchGatoProcess();
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Start on Windows login',
      type: 'checkbox',
      checked: isOpenAtLoginEnabled(),
      click: (item) => setOpenAtLogin(item.checked)
    },
    {
      label: 'Mute Sound Effects',
      type: 'checkbox',
      checked: Boolean(config?.muted),
      click: (item) => {
        persistConfig({ ...config, muted: item.checked });
      }
    },
    {
      label: 'Reset Window Position',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        stopSnapGlide();
        const workArea = screen.getPrimaryDisplay().workArea;
        const pos = getDefaultWindowPosition(workArea, currentMode);
        const size = getTargetWindowSize(currentMode, workArea);
        mainWindow.setResizable(true);
        mainWindow.setBounds({ x: pos.x, y: pos.y, width: size.width, height: size.height });
        mainWindow.setResizable(false);
        const focusedPos = getDefaultWindowPosition(workArea, 'focused');
        persistConfig({ ...config, windowBounds: focusedPos });
        if (!mainWindow.isVisible()) mainWindow.show();
      }
    },
    { type: 'separator' },
    {
      label: 'Quit Typewriter',
      click: () => app.quit()
    }
  ]);
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(buildTrayMenu());
}

function createAppTray() {
  if (tray && !tray.isDestroyed()) return;
  const iconPath = getTrayIconPath();
  if (!iconPath) return;
  const image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) return;

  tray = new Tray(image);
  tray.setToolTip('Typewriter — Checklist Runner');
  tray.on('click', () => toggleWindowVisibility());
  updateTrayMenu();
}

function getManagedRecordsDefault() {
  return path.join(app.getPath('documents'), 'Typewriter');
}

function launchGatoProcess() {
  try {
    const target = resolveGatoLaunchTarget({
      isPackaged: app.isPackaged,
      execPath: process.execPath,
      appPath: app.getAppPath()
    });
    if (!target) {
      return false;
    }
    const child = spawn(target.command, target.args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();
    return true;
  } catch (err) {
    console.error('Failed to spawn Gato:', err);
    return false;
  }
}

async function promptForRecordsSetup(parentWindow) {
  const result = await dialog.showMessageBox(parentWindow, {
    type: 'question',
    title: 'Typewriter — Plan Records Setup',
    message: 'Where should Typewriter store & sync your plan records?',
    detail:
      'Records include copied/imported .md plans, .progress.json sidecars, completion timestamps, aborted-plan logs, and session notes. Pick Documents\\Typewriter or any Markdown notes folder (Obsidian, Logseq, VS Code, etc.).',
    buttons: ['Use Documents\\Typewriter', 'Choose Folder...', 'Later'],
    defaultId: 0,
    cancelId: 2,
    noLink: true
  });

  if (result.response === 0) {
    const managedDir = getManagedRecordsDefault();
    fs.mkdirSync(managedDir, { recursive: true });
    return persistConfig({ ...config, recordsDir: managedDir });
  }

  if (result.response === 1) {
    return chooseRecordsDirDialog(parentWindow);
  }

  return config;
}

async function chooseRecordsDirDialog(parentWindow) {
  const defaultPath = config?.recordsDir || app.getPath('documents');
  const result = await dialog.showOpenDialog(parentWindow, {
    title: 'Choose Records / Markdown Plans Folder for Typewriter',
    defaultPath,
    buttonLabel: 'Use This Folder',
    properties: ['openDirectory', 'createDirectory']
  });

  if (!result.canceled && result.filePaths.length > 0) {
    const chosenDir = result.filePaths[0];
    fs.mkdirSync(chosenDir, { recursive: true });
    return persistConfig({ ...config, recordsDir: chosenDir });
  }

  return config;
}

async function ensureRecordsDir(parentWindow) {
  if (config?.recordsDir) {
    fs.mkdirSync(config.recordsDir, { recursive: true });
    return config.recordsDir;
  }
  await promptForRecordsSetup(parentWindow);
  return config?.recordsDir || null;
}

async function openPlanFileDialog(parentWindow) {
  const defaultPath = config?.recordsDir || app.getPath('documents');
  const result = await dialog.showOpenDialog(parentWindow, {
    title: 'Open Markdown Plan for Typewriter',
    defaultPath,
    buttonLabel: 'Load Plan',
    filters: [{ name: 'Markdown Plans', extensions: ['md', 'txt'] }],
    properties: ['openFile']
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const recordsDir = await ensureRecordsDir(parentWindow);
  if (!recordsDir) {
    return { ok: false, canceled: true };
  }

  const session = await importPlanFromFile(result.filePaths[0], recordsDir);
  if (session.ok) {
    persistConfig({ ...config, activePlanPath: session.planPath });
  }
  return session;
}

function stopShake() {
  if (shakeTimer) {
    clearInterval(shakeTimer);
    shakeTimer = null;
  }
}

function stopSnapGlide() {
  if (snapGlideTimer) {
    clearInterval(snapGlideTimer);
    snapGlideTimer = null;
  }
}

function stopDragLoop() {
  if (dragTimer) {
    clearInterval(dragTimer);
    dragTimer = null;
  }
}

function tickWindowDrag() {
  if (!dragState || !mainWindow || mainWindow.isDestroyed()) {
    stopDragLoop();
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  const now = Date.now();
  const dx = cursor.x - dragState.lastCursorX;
  const dy = cursor.y - dragState.lastCursorY;
  dragState.vx = dx === 0 && now - dragState.lastMoveAt > 60 ? 0 : dx;
  dragState.vy = dy === 0 && now - dragState.lastMoveAt > 60 ? 0 : dy;
  if (dx !== 0 || dy !== 0) {
    dragState.lastCursorX = cursor.x;
    dragState.lastCursorY = cursor.y;
    dragState.lastMoveAt = now;
  }

  const rawX = dragState.winX + (cursor.x - dragState.cursorX);
  const rawY = dragState.winY + (cursor.y - dragState.cursorY);
  const workArea = screen.getDisplayNearestPoint(cursor).workArea;

  const snapped = applyMagneticDrag({
    rawX,
    rawY,
    windowSize: { width: dragState.winWidth, height: dragState.winHeight },
    workArea,
    state: dragState.snapState
  });
  dragState.snapState = snapped.state;

  if (snapped.x !== dragState.lastAppliedX || snapped.y !== dragState.lastAppliedY) {
    dragState.lastAppliedX = snapped.x;
    dragState.lastAppliedY = snapped.y;
    mainWindow.setBounds({
      x: snapped.x,
      y: snapped.y,
      width: dragState.winWidth,
      height: dragState.winHeight
    });
  }
}

function glideWindowTo(targetX, targetY) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  stopSnapGlide();
  const start = mainWindow.getBounds();
  if (start.x === targetX && start.y === targetY) {
    return;
  }

  const steps = 5;
  let step = 0;
  snapGlideTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      stopSnapGlide();
      return;
    }
    step += 1;
    const t = step / steps;
    const ease = 1 - Math.pow(1 - t, 3);
    const nextX = Math.round(start.x + (targetX - start.x) * ease);
    const nextY = Math.round(start.y + (targetY - start.y) * ease);
    mainWindow.setPosition(nextX, nextY);
    if (step >= steps) {
      stopSnapGlide();
    }
  }, 16);
}

function shakeWindowForError() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  stopShake();

  const origin = mainWindow.getBounds();
  const startedAt = Date.now();
  const durationMs = 460;

  shakeTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      stopShake();
      return;
    }
    if (Date.now() - startedAt >= durationMs) {
      stopShake();
      mainWindow.setPosition(origin.x, origin.y);
      return;
    }
    const dx = Math.floor(Math.random() * 15) - 7;
    const dy = Math.floor(Math.random() * 9) - 4;
    mainWindow.setPosition(origin.x + dx, origin.y + dy);
  }, 36);
}

function applyWindowMode(mode) {
  currentMode = mode === 'list' ? 'list' : 'focused';
  if (!mainWindow || mainWindow.isDestroyed()) {
    return null;
  }
  stopShake();
  stopSnapGlide();

  const currentBounds = mainWindow.getBounds();
  const workArea = screen.getDisplayMatching(currentBounds).workArea;
  const nextBounds = computeModeResizeBounds(currentBounds, currentMode, workArea);

  mainWindow.setResizable(true);
  mainWindow.setBounds(nextBounds);
  mainWindow.setResizable(false);

  const focusedOrigin = computeModeResizeBounds(nextBounds, 'focused', workArea);
  persistConfig({
    ...config,
    windowBounds: { x: focusedOrigin.x, y: focusedOrigin.y }
  });
  return nextBounds;
}

function formatRecordsMenuLabel(recordsDir) {
  if (!recordsDir) {
    return 'Records Folder: Not Set';
  }
  const base = path.basename(recordsDir) || recordsDir;
  return `Records: ${base}`;
}

function toggleWindowVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isVisible()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function applyToggleShortcut(accelerator) {
  const candidate = typeof accelerator === 'string' ? accelerator.trim() : '';
  if (!candidate) {
    return { ok: false, error: 'Shortcut cannot be empty.' };
  }

  const prev = config?.toggleShortcut || 'Ctrl+Alt+T';
  globalShortcut.unregisterAll();

  let registered = false;
  try {
    registered = globalShortcut.register(candidate, toggleWindowVisibility);
  } catch {
    registered = false;
  }

  if (!registered) {
    if (prev && prev !== candidate) {
      try {
        globalShortcut.register(prev, toggleWindowVisibility);
      } catch {
        // Ignore fallback failure
      }
    }
    return { ok: false, error: 'Shortcut unavailable or reserved by Windows.' };
  }

  persistConfig({ ...config, toggleShortcut: candidate });
  return { ok: true, toggleShortcut: candidate };
}

async function showWidgetContextMenu() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  const recentPlans = config?.recordsDir ? await listRecentPlans(config.recordsDir, 8) : [];
  const recentSubmenu =
    recentPlans.length > 0
      ? recentPlans.map((item) => ({
          label: `${item.title} (${item.completedCount}/${item.totalCount})`,
          type: 'radio',
          checked: config.activePlanPath === item.planPath,
          click: async () => {
            const session = await loadPlanFromStoredPath(item.planPath);
            if (session.ok) {
              persistConfig({ ...config, activePlanPath: session.planPath });
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('plan:loaded', session);
              }
            }
          }
        }))
      : [{ label: 'No saved plans yet', enabled: false }];

  const themeChoices = [
    { id: 'ginger', label: 'Cozy Gato Ginger (Default)' },
    { id: 'classic', label: 'Classic Red & Cream' },
    { id: 'midnight', label: 'Midnight AMOLED' }
  ];

  const menu = Menu.buildFromTemplate([
    { label: formatRecordsMenuLabel(config.recordsDir), enabled: false },
    { type: 'separator' },
    {
      label: 'Open Plan File...',
      click: async () => {
        try {
          const result = await openPlanFileDialog(mainWindow);
          if (result && !result.canceled && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('plan:loaded', result);
          }
        } catch (err) {
          console.error('Failed opening plan file:', err);
        }
      }
    },
    {
      label: 'Recent Plans',
      submenu: recentSubmenu
    },
    {
      label: 'Start New Plan (Save Current)',
      enabled: Boolean(config.activePlanPath),
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('ui:new-plan');
        }
      }
    },
    {
      label: 'Reload Active Plan from Disk',
      enabled: Boolean(config.activePlanPath),
      click: async () => {
        if (!config.activePlanPath) return;
        try {
          const result = await loadPlanFromStoredPath(config.activePlanPath, { preferMarkdown: true });
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('plan:reloaded', result);
          }
        } catch (err) {
          console.error('Failed reloading plan from disk:', err);
        }
      }
    },
    {
      label: 'Choose Records Folder...',
      click: () => {
        chooseRecordsDirDialog(mainWindow).catch((err) => {
          console.error('Failed choosing records folder:', err);
        });
      }
    },
    { type: 'separator' },
    {
      label: 'Theme',
      submenu: themeChoices.map((choice) => ({
        label: choice.label,
        type: 'radio',
        checked: config.theme === choice.id,
        click: () => {
          persistConfig({ ...config, theme: choice.id });
        }
      }))
    },
    {
      label: 'Mute Sound Effects',
      type: 'checkbox',
      checked: Boolean(config.muted),
      click: (item) => {
        persistConfig({ ...config, muted: item.checked });
      }
    },
    {
      label: 'Start on Windows login',
      type: 'checkbox',
      checked: isOpenAtLoginEnabled(),
      click: (item) => {
        setOpenAtLogin(item.checked);
      }
    },
    {
      label: 'Reset Window Position',
      click: () => {
        stopSnapGlide();
        const workArea = screen.getPrimaryDisplay().workArea;
        const pos = getDefaultWindowPosition(workArea, currentMode);
        const size = getTargetWindowSize(currentMode, workArea);
        mainWindow.setResizable(true);
        mainWindow.setBounds({ x: pos.x, y: pos.y, width: size.width, height: size.height });
        mainWindow.setResizable(false);
        const focusedPos = getDefaultWindowPosition(workArea, 'focused');
        persistConfig({ ...config, windowBounds: focusedPos });
      }
    },
    { type: 'separator' },
    {
      label: `Hide Typewriter (${config.toggleShortcut || 'Ctrl+Alt+T'})`,
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.hide();
        }
      }
    },
    {
      label: 'Set Hide/Show Shortcut...',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('ui:open-shortcut-modal');
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Quit Typewriter',
      click: () => app.quit()
    }
  ]);

  menu.popup({ window: mainWindow });
}

function createWindow() {
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;
  const initialSize = getTargetWindowSize('focused', primaryWorkArea);
  const initialPos = isPointVisibleOnAnyDisplay(config.windowBounds)
    ? config.windowBounds
    : getDefaultWindowPosition(primaryWorkArea, 'focused');

  mainWindow = new BrowserWindow({
    title: 'Typewriter',
    icon: getAppIconPath(),
    width: initialSize.width,
    height: initialSize.height,
    x: initialPos.x,
    y: initialPos.y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    thickFrame: false,
    roundedCorners: false,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.removeMenu();
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin' && typeof mainWindow.setVisibleOnAllWorkspaces === 'function') {
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('show', updateTrayMenu);
  mainWindow.on('hide', updateTrayMenu);

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  const smokeArg = process.argv.find((arg) => arg.startsWith('--smoke-screenshot='));
  const smokeThemeArg = process.argv.find((arg) => arg.startsWith('--smoke-theme='));
  const smokePlanArg = process.argv.find((arg) => arg.startsWith('--smoke-plan='));
  const smokeModeArg = process.argv.find((arg) => arg.startsWith('--smoke-mode='));
  const smokeModalArg = process.argv.find((arg) => arg.startsWith('--smoke-modal='));

  mainWindow.webContents.once('did-finish-load', async () => {
    if (smokeArg) {
      try {
        if (smokeThemeArg) {
          const theme = smokeThemeArg.slice('--smoke-theme='.length);
          if (VALID_THEMES.has(theme)) {
            persistConfig({ ...config, theme }, { syncBridge: false });
          }
        }
        if (smokePlanArg) {
          const planFile = smokePlanArg.slice('--smoke-plan='.length);
          const recordsDir = config.recordsDir || path.dirname(planFile);
          persistConfig({ ...config, recordsDir }, { syncBridge: false });
          const session = await importPlanFromFile(planFile, recordsDir);
          if (session.ok && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('smoke:state', {
              session,
              mode: smokeModeArg ? smokeModeArg.slice('--smoke-mode='.length) : 'focused',
              modal: smokeModalArg ? smokeModalArg.slice('--smoke-modal='.length) : null
            });
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 650));
        if (mainWindow && !mainWindow.isDestroyed()) {
          const outPath = smokeArg.slice('--smoke-screenshot='.length);
          const image = await mainWindow.webContents.capturePage();
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, image.toPNG());
        }
      } finally {
        app.quit();
      }
      return;
    }

    if (!config.recordsDir && mainWindow && !mainWindow.isDestroyed()) {
      await promptForRecordsSetup(mainWindow);
    }
  });

  mainWindow.on('closed', () => {
    stopDragLoop();
    stopShake();
    stopSnapGlide();
    dragState = null;
    mainWindow = null;
  });
}

async function handleGatoBridgeEvent(eventName, payload) {
  if (eventName === 'status') {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('gato:status', { connected: true, snapshot: payload });
    }
    return;
  }

  if (eventName === 'theme-changed') {
    if (VALID_THEMES.has(payload?.theme) && payload.theme !== config.theme) {
      persistConfig({ ...config, theme: payload.theme }, { syncBridge: false });
    }
    return;
  }

  if (eventName === 'session-completed') {
    const sessionId = payload?.sessionId;
    if (sessionId && handledCompletedSessionIds.has(sessionId)) {
      return;
    }
    if (sessionId) {
      handledCompletedSessionIds.add(sessionId);
    }

    let updatedSession = null;
    const linked = payload?.linkedTask;
    if (linked?.planPath && Number.isInteger(linked.taskIndex)) {
      const res = await incrementTaskPomodoro(linked.planPath, linked.taskIndex);
      if (res && res.ok) {
        updatedSession = res;
      }
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('gato:session-completed', {
        ...payload,
        updatedSession
      });
    }
  }
}

function registerIpcHandlers() {
  ipcMain.handle('config:get', () => config);

  ipcMain.handle('config:choose-records-dir', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return config;
    }
    return chooseRecordsDirDialog(mainWindow);
  });

  ipcMain.handle('config:set-theme', (_event, theme) => {
    if (!VALID_THEMES.has(theme)) {
      return config;
    }
    return persistConfig({ ...config, theme });
  });

  ipcMain.handle('config:set-muted', (_event, muted) => {
    return persistConfig({ ...config, muted: Boolean(muted) });
  });

  ipcMain.handle('config:set-toggle-shortcut', (_event, accelerator) => {
    return applyToggleShortcut(accelerator);
  });

  ipcMain.handle('window:hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  });

  ipcMain.handle('plan:open-dialog', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { canceled: true };
    }
    return openPlanFileDialog(mainWindow);
  });

  ipcMain.handle('plan:list-recent', async () => {
    if (!config?.recordsDir) {
      return [];
    }
    return listRecentPlans(config.recordsDir, 8);
  });

  ipcMain.handle('plan:load-stored', async (_event, storedPath) => {
    if (!storedPath) {
      return { ok: false, error: 'Missing plan path.' };
    }
    const session = await loadPlanFromStoredPath(storedPath);
    if (session.ok) {
      persistConfig({ ...config, activePlanPath: session.planPath });
    }
    return session;
  });

  ipcMain.handle('plan:import-file', async (_event, sourcePath) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Window closed.' };
    }
    const recordsDir = await ensureRecordsDir(mainWindow);
    if (!recordsDir) {
      return { ok: false, canceled: true };
    }
    const session = await importPlanFromFile(sourcePath, recordsDir);
    if (session.ok) {
      persistConfig({ ...config, activePlanPath: session.planPath });
    }
    return session;
  });

  ipcMain.handle('plan:import-text', async (_event, payload) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Window closed.' };
    }
    const recordsDir = await ensureRecordsDir(mainWindow);
    if (!recordsDir) {
      return { ok: false, canceled: true };
    }
    const rawText = typeof payload === 'string' ? payload : payload?.text;
    const allowShorthand = Boolean(typeof payload === 'object' && payload?.allowShorthand);
    const markdownText = allowShorthand ? normalizeTypedPlanInput(rawText) : rawText;

    const session = await importPlanFromText(markdownText, recordsDir);
    if (session.ok) {
      persistConfig({ ...config, activePlanPath: session.planPath });
    }
    return session;
  });

  ipcMain.handle('plan:restore-active', async () => {
    if (!config?.activePlanPath) {
      return { ok: false, empty: true };
    }
    const session = await loadPlanFromStoredPath(config.activePlanPath);
    if (!session.ok) {
      persistConfig({ ...config, activePlanPath: null });
      return session;
    }
    return session;
  });

  ipcMain.handle('plan:reload-active', async () => {
    if (!config?.activePlanPath) {
      return { ok: false, empty: true };
    }
    return loadPlanFromStoredPath(config.activePlanPath, { preferMarkdown: true });
  });

  ipcMain.handle('plan:toggle-task', async (_event, { planPath, index, checked }) => {
    if (!planPath) {
      return { ok: false, error: 'No active plan.' };
    }
    return togglePlanTask(planPath, index, checked);
  });

  ipcMain.handle('plan:append-task', async (_event, { planPath, text, sectionIndex, position }) => {
    if (!planPath) {
      return { ok: false, error: 'No active plan.' };
    }
    return appendTaskToStoredPlan(planPath, text, { sectionIndex, position });
  });

  ipcMain.handle('plan:reorder-task', async (_event, { planPath, fromIndex, toIndex }) => {
    if (!planPath) {
      return { ok: false, error: 'No active plan.' };
    }
    return reorderTaskInStoredPlan(planPath, fromIndex, toIndex);
  });

  ipcMain.handle('plan:edit-task', async (_event, { planPath, index, text }) => {
    if (!planPath) {
      return { ok: false, error: 'No active plan.' };
    }
    return editTaskInStoredPlan(planPath, index, text);
  });

  ipcMain.handle('plan:delete-task', async (_event, { planPath, index }) => {
    if (!planPath) {
      return { ok: false, error: 'No active plan.' };
    }
    return deleteTaskFromStoredPlan(planPath, index);
  });

  ipcMain.handle('plan:restore-deleted-task', async (_event, { planPath, deletedTask }) => {
    if (!planPath) {
      return { ok: false, error: 'No active plan.' };
    }
    return restoreDeletedTaskInStoredPlan(planPath, deletedTask);
  });

  ipcMain.handle('plan:complete', async (_event, { planPath, note }) => {
    if (planPath && typeof note === 'string' && note.trim()) {
      await saveSessionNoteToPlan(planPath, note);
    }
    persistConfig({ ...config, activePlanPath: null });
    return { ok: true };
  });

  ipcMain.handle('plan:abort', async (_event, { planPath, action }) => {
    if (action === 'discard') {
      if (!config?.recordsDir) {
        return { ok: false, error: 'No records directory configured.' };
      }
      await discardStoredPlan(planPath, config.recordsDir);
    }
    persistConfig({ ...config, activePlanPath: null });
    return { ok: true };
  });

  ipcMain.handle('gato:get-status', async () => {
    if (!bridgeClient) {
      return { ok: false, offline: true, snapshot: null };
    }
    return bridgeClient.getStatus();
  });

  ipcMain.handle('gato:open', async () => {
    if (!bridgeClient) {
      return { ok: false, error: 'Bridge not initialized.' };
    }
    return bridgeClient.sendCommand({ type: 'show-widget' }, { autoLaunch: true });
  });

  ipcMain.handle('gato:end-early', async (_event, payload) => {
    if (!bridgeClient) {
      return { ok: false, error: 'Bridge not initialized.' };
    }
    return bridgeClient.sendCommand(
      { type: 'end-early', action: payload?.action || 'log' },
      { autoLaunch: false }
    );
  });

  ipcMain.handle('gato:focus-task', async (_event, payload) => {
    if (!bridgeClient) {
      return { ok: false, error: 'Bridge not initialized.' };
    }
    return bridgeClient.sendCommand(
      {
        type: 'focus-task',
        task: payload?.task || '',
        linkedTask: payload?.linkedTask || null,
        autoStart: Boolean(payload?.autoStart),
        replaceIfActive: Boolean(payload?.replaceIfActive)
      },
      { autoLaunch: true }
    );
  });

  ipcMain.handle('window:set-mode', (_event, mode) => {
    return applyWindowMode(mode);
  });

  ipcMain.handle('window:shake', () => {
    shakeWindowForError();
  });

  ipcMain.on('window:set-ignore-mouse', (_event, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed() || dragState) {
      return;
    }
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.handle('clipboard:copy-text', (_event, text) => {
    if (typeof text === 'string' && text.length > 0) {
      clipboard.writeText(text);
      return true;
    }
    return false;
  });

  ipcMain.on('window:drag-start', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    mainWindow.setIgnoreMouseEvents(false);
    stopDragLoop();
    stopShake();
    stopSnapGlide();
    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    dragState = {
      cursorX: cursor.x,
      cursorY: cursor.y,
      lastCursorX: cursor.x,
      lastCursorY: cursor.y,
      lastMoveAt: Date.now(),
      vx: 0,
      vy: 0,
      winX: bounds.x,
      winY: bounds.y,
      winWidth: bounds.width,
      winHeight: bounds.height,
      lastAppliedX: bounds.x,
      lastAppliedY: bounds.y,
      snapState: {}
    };
    dragTimer = setInterval(tickWindowDrag, 16);
  });

  ipcMain.on('window:drag-move', () => {
    // Handled by 60fps tickWindowDrag loop to avoid IPC flooding & DPI drift.
  });

  ipcMain.on('window:drag-end', () => {
    stopDragLoop();
    if (!dragState || !mainWindow || mainWindow.isDestroyed()) {
      dragState = null;
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    const staleVelocity = Date.now() - dragState.lastMoveAt > 90;
    const rawX = dragState.winX + (cursor.x - dragState.cursorX);
    const rawY = dragState.winY + (cursor.y - dragState.cursorY);
    const workArea = screen.getDisplayNearestPoint(cursor).workArea;

    const target = applyMagneticRelease({
      rawX,
      rawY,
      currentX: bounds.x,
      currentY: bounds.y,
      vx: staleVelocity ? 0 : dragState.vx,
      vy: staleVelocity ? 0 : dragState.vy,
      windowSize: { width: dragState.winWidth, height: dragState.winHeight },
      workArea,
      state: dragState.snapState
    });
    dragState = null;

    if (target.x !== bounds.x || target.y !== bounds.y) {
      glideWindowTo(target.x, target.y);
    }

    const focusedOrigin = computeModeResizeBounds(
      { x: target.x, y: target.y, width: bounds.width, height: bounds.height },
      'focused',
      workArea
    );
    persistConfig({
      ...config,
      windowBounds: { x: focusedOrigin.x, y: focusedOrigin.y }
    });
  });

  ipcMain.on('window:context-menu', () => {
    showWidgetContextMenu().catch((err) => {
      console.error('Failed showing context menu:', err);
    });
  });

  ipcMain.on('app:quit', () => {
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.productivity.typewriter');
    }
    Menu.setApplicationMenu(null);
    configPath = path.join(app.getPath('userData'), 'config.json');
    config = loadConfig(configPath);
    registerIpcHandlers();
    createWindow();

    const isSmoke = process.argv.some((arg) => arg.startsWith('--smoke-'));
    if (!isSmoke) {
      createAppTray();
      applyToggleShortcut(config.toggleShortcut || 'Ctrl+Alt+T');
      bridgeClient = createBridgeClient({
        bridgeFilePath: getBridgeFilePath(app.getPath('appData')),
        launchGato: launchGatoProcess,
        onEvent: (eventName, payload) => {
          handleGatoBridgeEvent(eventName, payload).catch((err) => {
            console.error('Failed handling Gato event:', err);
          });
        },
        onConnectionChange: ({ connected, snapshot }) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('gato:status', { connected, snapshot });
          }
        }
      });
      bridgeClient.start();
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
    if (bridgeClient) {
      bridgeClient.stop();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
