const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, Tray, dialog, globalShortcut, ipcMain, nativeImage, screen } = require('electron');
const { createBridgeServer, getBridgeFilePath } = require('./bridge-server');
const {
  VALID_THEMES,
  getTodayFocusCount,
  incrementTodayStatsInConfig,
  loadConfig,
  saveConfig
} = require('./config-store');
const { computeFlyoutBounds } = require('./flyout-bounds');
const { appendLogLine, formatSessionLine, resolveLogFilePath } = require('./log-formatter');
const { applyMagneticDrag, applyMagneticRelease } = require('./magnetic-snap');

const WINDOW_WIDTH = 144;
const WINDOW_HEIGHT = 108;
const FLYOUT_WIDTH = 212;
const FLYOUT_HEIGHT = 238;

let mainWindow = null;
let flyoutWindow = null;
let bridgeServer = null;
let tray = null;
let configPath = '';
let config = null;
let dragState = null;
let shakeTimer = null;
let snapGlideTimer = null;
let latestFlyoutState = null;
let registeredToggleShortcut = null;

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
  const shortcutLabel = config?.toggleShortcut || 'Ctrl+Alt+G';
  return Menu.buildFromTemplate([
    {
      label: visible ? `Hide Gatodoro (${shortcutLabel})` : `Show Gatodoro (${shortcutLabel})`,
      click: () => toggleWidgetVisibility()
    },
    {
      label: 'Open Controls',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (!mainWindow.isVisible()) mainWindow.show();
          mainWindow.focus();
          showFlyout({ focus: true });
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
      label: 'Mute Alarm Sound',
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
        const pos = getDefaultWindowPosition();
        mainWindow.setPosition(pos.x, pos.y);
        persistConfig({ ...config, windowBounds: pos });
        if (!mainWindow.isVisible()) mainWindow.show();
      }
    },
    { type: 'separator' },
    {
      label: 'Quit Gatodoro',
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
  tray.setToolTip('Gatodoro — Pomodoro Widget');
  tray.on('click', () => toggleWidgetVisibility());
  updateTrayMenu();
}

const flyoutCtrl = {
  crtHovered: false,
  flyoutHovered: false,
  inputLocked: false,
  openTimer: null,
  closeTimer: null
};

function isPointVisibleOnAnyDisplay(bounds) {
  if (!bounds) {
    return false;
  }
  const displays = screen.getAllDisplays();
  return displays.some((display) => {
    const area = display.workArea;
    return (
      bounds.x + WINDOW_WIDTH > area.x + 24 &&
      bounds.x < area.x + area.width - 24 &&
      bounds.y + WINDOW_HEIGHT > area.y + 24 &&
      bounds.y < area.y + area.height - 24
    );
  });
}

function getDefaultWindowPosition() {
  const workArea = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(workArea.x + workArea.width - WINDOW_WIDTH - 32),
    y: Math.round(workArea.y + workArea.height - WINDOW_HEIGHT - 32)
  };
}

function enrichConfig(cfg) {
  if (!cfg) return cfg;
  return {
    ...cfg,
    todayCount: getTodayFocusCount(cfg)
  };
}

function buildBridgeSnapshot() {
  const base = latestFlyoutState || {
    state: 'setup',
    mode: 'focus',
    remainingText: '25:00',
    isPaused: false,
    sessionTask: '',
    linkedTask: null
  };
  return {
    ...base,
    theme: config?.theme || 'ginger',
    todayCount: getTodayFocusCount(config)
  };
}

function persistConfig(nextConfig) {
  const prevTheme = config?.theme;
  config = saveConfig(configPath, nextConfig);
  const enriched = enrichConfig(config);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('config:updated', enriched);
  }
  if (flyoutWindow && !flyoutWindow.isDestroyed()) {
    flyoutWindow.webContents.send('config:updated', enriched);
  }
  if (bridgeServer) {
    if (config.theme !== prevTheme) {
      bridgeServer.broadcast('theme-changed', { theme: config.theme });
    }
    bridgeServer.broadcast('status', buildBridgeSnapshot());
  }
  updateTrayMenu();
  return enriched;
}

function toggleWidgetVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isVisible()) {
    hideFlyout();
    mainWindow.hide();
    return;
  }
  mainWindow.show();
  mainWindow.focus();
}

function applyToggleShortcut(accelerator) {
  const candidate = typeof accelerator === 'string' ? accelerator.trim() : '';
  if (!candidate) {
    return { ok: false, error: 'Shortcut cannot be empty.' };
  }
  if (registeredToggleShortcut === candidate && globalShortcut.isRegistered(candidate)) {
    return { ok: true, toggleShortcut: candidate };
  }

  const prev = registeredToggleShortcut;
  if (prev) {
    globalShortcut.unregister(prev);
  }

  let registered = false;
  try {
    registered = globalShortcut.register(candidate, toggleWidgetVisibility);
  } catch {
    registered = false;
  }

  if (!registered) {
    if (prev) {
      try {
        globalShortcut.register(prev, toggleWidgetVisibility);
        registeredToggleShortcut = prev;
      } catch {
        registeredToggleShortcut = null;
      }
    }
    return { ok: false, error: `Shortcut "${candidate}" is unavailable or invalid.` };
  }

  registeredToggleShortcut = candidate;
  if (config && config.toggleShortcut !== candidate) {
    persistConfig({ ...config, toggleShortcut: candidate });
  }
  return { ok: true, toggleShortcut: candidate };
}

function getDocumentsDefaultPath(mode) {
  const docsDir = app.getPath('documents');
  return mode === 'file' ? path.join(docsDir, 'pomodoro-log.md') : docsDir;
}

async function promptForLogMode(parentWindow) {
  const result = await dialog.showMessageBox(parentWindow, {
    type: 'question',
    title: 'Gatodoro — Markdown Log Setup',
    message: 'Where should Gatodoro log your Pomodoro sessions?',
    detail:
      'Pick a single Markdown (.md) file or a Daily Notes folder (works with Obsidian, Logseq, VS Code, or any plain .md folder) to append automatically to YYYY-MM-DD.md.',
    buttons: ['Single Markdown File', 'Daily Notes Folder (YYYY-MM-DD.md)', 'Later'],
    defaultId: 0,
    cancelId: 2,
    noLink: true
  });

  if (result.response === 0) return 'file';
  if (result.response === 1) return 'daily-folder';
  return null;
}

async function chooseLogTargetFlow(parentWindow, requestedMode) {
  const mode = requestedMode || (await promptForLogMode(parentWindow));
  if (!mode) {
    return enrichConfig(config);
  }

  if (mode === 'file') {
    const defaultPath =
      config?.logTarget?.mode === 'file' ? config.logTarget.path : getDocumentsDefaultPath('file');
    const result = await dialog.showSaveDialog(parentWindow, {
      title: 'Choose Markdown Log File for Gatodoro',
      defaultPath,
      buttonLabel: 'Use This File',
      filters: [{ name: 'Markdown', extensions: ['md'] }]
    });
    if (!result.canceled && result.filePath) {
      return persistConfig({
        ...config,
        logTarget: { mode: 'file', path: result.filePath }
      });
    }
    return enrichConfig(config);
  }

  if (mode === 'daily-folder') {
    const defaultPath =
      config?.logTarget?.mode === 'daily-folder'
        ? config.logTarget.path
        : getDocumentsDefaultPath('daily-folder');
    const result = await dialog.showOpenDialog(parentWindow, {
      title: 'Choose Daily Notes Folder for Gatodoro',
      defaultPath,
      buttonLabel: 'Use This Folder',
      properties: ['openDirectory', 'createDirectory']
    });
    if (!result.canceled && result.filePaths.length > 0) {
      return persistConfig({
        ...config,
        logTarget: { mode: 'daily-folder', path: result.filePaths[0] }
      });
    }
  }

  return enrichConfig(config);
}

function formatLogTargetMenuLabel(logTarget) {
  if (!logTarget) {
    return 'Markdown Log: Not Set';
  }
  const baseName = path.basename(logTarget.path) || logTarget.path;
  const suffix = logTarget.mode === 'daily-folder' ? ' (Daily Notes)' : ' (File)';
  return `Log: ${baseName}${suffix}`;
}

function showWidgetContextMenu() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  const activeTheme = config?.theme || 'ginger';
  const shortcutLabel = config?.toggleShortcut || 'Ctrl+Alt+G';

  const menu = Menu.buildFromTemplate([
    { label: formatLogTargetMenuLabel(config.logTarget), enabled: false },
    { type: 'separator' },
    {
      label: 'Choose Markdown Log File...',
      click: () => {
        chooseLogTargetFlow(mainWindow, 'file').catch((err) => {
          console.error('Failed choosing log file:', err);
        });
      }
    },
    {
      label: 'Choose Daily Notes Folder...',
      click: () => {
        chooseLogTargetFlow(mainWindow, 'daily-folder').catch((err) => {
          console.error('Failed choosing daily folder:', err);
        });
      }
    },
    {
      label: 'Theme',
      submenu: [
        {
          label: 'Cozy Gato Ginger',
          type: 'radio',
          checked: activeTheme === 'ginger',
          click: () => persistConfig({ ...config, theme: 'ginger' })
        },
        {
          label: 'Classic Red',
          type: 'radio',
          checked: activeTheme === 'classic',
          click: () => persistConfig({ ...config, theme: 'classic' })
        },
        {
          label: 'Midnight AMOLED',
          type: 'radio',
          checked: activeTheme === 'midnight',
          click: () => persistConfig({ ...config, theme: 'midnight' })
        }
      ]
    },
    {
      label: 'Mute Alarm Sound',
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
    { type: 'separator' },
    {
      label: `Hide Gatodoro (${shortcutLabel})`,
      click: () => {
        hideFlyout();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.hide();
        }
      }
    },
    {
      label: 'Set Hide/Show Shortcut...',
      click: () => {
        showFlyout({ focus: true });
        if (flyoutWindow && !flyoutWindow.isDestroyed()) {
          flyoutWindow.webContents.send('ui:open-shortcut-modal');
        }
      }
    },
    {
      label: 'Reset Window Position',
      click: () => {
        stopSnapGlide();
        const pos = getDefaultWindowPosition();
        mainWindow.setPosition(pos.x, pos.y);
        persistConfig({ ...config, windowBounds: pos });
      }
    },
    { type: 'separator' },
    {
      label: 'Quit Gatodoro',
      click: () => app.quit()
    }
  ]);

  menu.popup({ window: mainWindow });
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

function shakeWindowForAlarm() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  stopShake();

  const origin = mainWindow.getBounds();
  const startedAt = Date.now();
  const durationMs = 2000;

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
    const dy = Math.floor(Math.random() * 15) - 7;
    mainWindow.setPosition(origin.x + dx, origin.y + dy);
  }, 40);
}

function createFramelessWidgetWindow({ width, height, x, y }) {
  const iconPath = getAppIconPath();
  const win = new BrowserWindow({
    title: 'Gatodoro',
    icon: iconPath,
    width,
    height,
    x,
    y,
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

  win.removeMenu();
  win.setMenuBarVisibility(false);
  win.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin' && typeof win.setVisibleOnAllWorkspaces === 'function') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  return win;
}

function clearFlyoutTimers() {
  if (flyoutCtrl.openTimer) {
    clearTimeout(flyoutCtrl.openTimer);
    flyoutCtrl.openTimer = null;
  }
  if (flyoutCtrl.closeTimer) {
    clearTimeout(flyoutCtrl.closeTimer);
    flyoutCtrl.closeTimer = null;
  }
}

function hideFlyout() {
  clearFlyoutTimers();
  flyoutCtrl.inputLocked = false;
  if (flyoutWindow && !flyoutWindow.isDestroyed() && flyoutWindow.isVisible()) {
    flyoutWindow.hide();
  }
}

function scheduleFlyoutClose(delayMs = 260) {
  if (flyoutCtrl.closeTimer) {
    clearTimeout(flyoutCtrl.closeTimer);
  }
  flyoutCtrl.closeTimer = setTimeout(() => {
    flyoutCtrl.closeTimer = null;
    if (
      flyoutCtrl.crtHovered ||
      flyoutCtrl.flyoutHovered ||
      flyoutCtrl.inputLocked ||
      (flyoutWindow && !flyoutWindow.isDestroyed() && flyoutWindow.isFocused())
    ) {
      return;
    }
    hideFlyout();
  }, delayMs);
}

function showFlyout({ focus = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed() || !flyoutWindow || flyoutWindow.isDestroyed()) {
    return;
  }
  clearFlyoutTimers();
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  const mainBounds = mainWindow.getBounds();
  const workArea = screen.getDisplayMatching(mainBounds).workArea;
  const pos = computeFlyoutBounds(
    mainBounds,
    { width: FLYOUT_WIDTH, height: FLYOUT_HEIGHT },
    workArea
  );
  flyoutWindow.setPosition(pos.x, pos.y);
  if (latestFlyoutState) {
    flyoutWindow.webContents.send('flyout:state', latestFlyoutState);
  }
  if (focus) {
    flyoutWindow.show();
    flyoutWindow.focus();
  } else if (!flyoutWindow.isVisible()) {
    flyoutWindow.showInactive();
  }
}

function createFlyoutWindow() {
  const initialPos = getDefaultWindowPosition();
  flyoutWindow = createFramelessWidgetWindow({
    width: FLYOUT_WIDTH,
    height: FLYOUT_HEIGHT,
    x: initialPos.x,
    y: initialPos.y
  });

  flyoutWindow.loadFile(path.join(__dirname, '../renderer/flyout.html'));

  flyoutWindow.webContents.on('did-finish-load', () => {
    if (latestFlyoutState && flyoutWindow && !flyoutWindow.isDestroyed()) {
      flyoutWindow.webContents.send('flyout:state', latestFlyoutState);
    }
    if (flyoutWindow && !flyoutWindow.isDestroyed()) {
      flyoutWindow.webContents.send('config:updated', enrichConfig(config));
    }
  });

  flyoutWindow.on('blur', () => {
    flyoutCtrl.inputLocked = false;
    scheduleFlyoutClose(120);
  });

  flyoutWindow.on('closed', () => {
    clearFlyoutTimers();
    flyoutWindow = null;
  });
}

function createWindow() {
  const initialPos = isPointVisibleOnAnyDisplay(config.windowBounds)
    ? config.windowBounds
    : getDefaultWindowPosition();

  mainWindow = createFramelessWidgetWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    x: initialPos.x,
    y: initialPos.y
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
  const smokeFlyoutArg = process.argv.find((arg) => arg.startsWith('--smoke-flyout='));
  const skipSetupPrompt = process.argv.includes('--from-bridge');

  mainWindow.webContents.once('did-finish-load', async () => {
    if (smokeArg || smokeFlyoutArg) {
      setTimeout(async () => {
        try {
          if (smokeArg) {
            const outPath = smokeArg.slice('--smoke-screenshot='.length);
            const image = await mainWindow.webContents.capturePage();
            fs.mkdirSync(path.dirname(outPath), { recursive: true });
            fs.writeFileSync(outPath, image.toPNG());
          }
          if (smokeFlyoutArg && flyoutWindow && !flyoutWindow.isDestroyed()) {
            const outPath = smokeFlyoutArg.slice('--smoke-flyout='.length);
            showFlyout({ focus: false });
            await new Promise((r) => setTimeout(r, 250));
            const image = await flyoutWindow.webContents.capturePage();
            fs.mkdirSync(path.dirname(outPath), { recursive: true });
            fs.writeFileSync(outPath, image.toPNG());
          }
        } finally {
          app.quit();
        }
      }, 350);
      return;
    }

    if (!skipSetupPrompt && !config.logTarget && mainWindow && !mainWindow.isDestroyed()) {
      await chooseLogTargetFlow(mainWindow);
    }
  });

  mainWindow.on('closed', () => {
    stopShake();
    stopSnapGlide();
    clearFlyoutTimers();
    dragState = null;
    if (flyoutWindow && !flyoutWindow.isDestroyed()) {
      flyoutWindow.destroy();
    }
    flyoutWindow = null;
    mainWindow = null;
  });

  createFlyoutWindow();
}

async function handleBridgeCommand(cmd) {
  if (!cmd || typeof cmd !== 'object') {
    return { ok: false, error: 'Invalid command.' };
  }

  if (cmd.type === 'set-theme') {
    if (!VALID_THEMES.has(cmd.theme)) {
      return { ok: false, error: 'Invalid theme.' };
    }
    if (config.theme !== cmd.theme) {
      persistConfig({ ...config, theme: cmd.theme });
    }
    return { ok: true, theme: config.theme };
  }

  if (cmd.type === 'show-widget') {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Gato window unavailable.' };
    }
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    mainWindow.focus();
    setTimeout(() => {
      showFlyout({ focus: true });
    }, 60);
    return { ok: true };
  }

  if (cmd.type === 'end-early') {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Gatodoro window unavailable.' };
    }
    mainWindow.webContents.send('bridge:command', cmd);
    return { ok: true };
  }

  if (cmd.type === 'focus-task') {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Gato window unavailable.' };
    }
    const activeState = latestFlyoutState?.state;
    const isBusy = activeState === 'timer' || activeState === 'alarm';
    if (isBusy && !cmd.replaceIfActive) {
      return {
        ok: false,
        busy: true,
        activeTask: latestFlyoutState?.sessionTask || 'Focus Session',
        remainingText: latestFlyoutState?.remainingText || ''
      };
    }

    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    mainWindow.webContents.send('bridge:command', cmd);
    if (!cmd.autoStart) {
      setTimeout(() => {
        showFlyout({ focus: true });
      }, 60);
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unsupported command.' };
}

function registerIpcHandlers() {
  ipcMain.handle('config:get', () => enrichConfig(config));

  ipcMain.handle('config:choose-log-target', async (_event, mode) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return enrichConfig(config);
    }
    return chooseLogTargetFlow(mainWindow, mode);
  });

  ipcMain.handle('config:set-muted', (_event, muted) => {
    return persistConfig({ ...config, muted: Boolean(muted) });
  });

  ipcMain.handle('config:set-theme', (_event, theme) => {
    if (!VALID_THEMES.has(theme)) {
      return enrichConfig(config);
    }
    return persistConfig({ ...config, theme });
  });

  ipcMain.handle('config:set-toggle-shortcut', (_event, accelerator) => {
    return applyToggleShortcut(accelerator);
  });

  ipcMain.handle('config:set-last-minutes', (_event, minutes) => {
    const parsed = Number.parseInt(String(minutes ?? '').trim(), 10);
    if (!Number.isFinite(parsed)) {
      return enrichConfig(config);
    }
    const clamped = Math.max(1, Math.min(180, parsed));
    if (config.lastMinutes === clamped) {
      return enrichConfig(config);
    }
    return persistConfig({ ...config, lastMinutes: clamped });
  });

  ipcMain.handle('stats:record-completed-focus', () => {
    return persistConfig(incrementTodayStatsInConfig(config));
  });

  ipcMain.handle('log:append-session', async (_event, session) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'Window closed.' };
    }
    if (!config.logTarget) {
      await chooseLogTargetFlow(mainWindow);
    }
    if (!config.logTarget) {
      return { ok: false, canceled: true };
    }

    const now = new Date();
    const targetFile = resolveLogFilePath(config.logTarget, now);
    const line = formatSessionLine({
      completed: Boolean(session?.completed),
      timestamp: now,
      plannedMinutes: session?.plannedMinutes,
      elapsedMs: session?.elapsedMs,
      task: session?.task
    });

    await appendLogLine(targetFile, line);
    return { ok: true, filePath: targetFile, line };
  });

  ipcMain.handle('window:shake', () => {
    shakeWindowForAlarm();
  });

  ipcMain.handle('window:hide', () => {
    hideFlyout();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  });

  ipcMain.on('window:drag-start', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    stopShake();
    stopSnapGlide();
    hideFlyout();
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
      snapState: {}
    };
  });

  ipcMain.on('window:drag-move', () => {
    if (!dragState || !mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const now = Date.now();
    const dx = cursor.x - dragState.lastCursorX;
    const dy = cursor.y - dragState.lastCursorY;
    dragState.vx = dx === 0 && now - dragState.lastMoveAt > 60 ? 0 : dx;
    dragState.vy = dy === 0 && now - dragState.lastMoveAt > 60 ? 0 : dy;
    dragState.lastCursorX = cursor.x;
    dragState.lastCursorY = cursor.y;
    dragState.lastMoveAt = now;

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
    mainWindow.setPosition(snapped.x, snapped.y);
  });

  ipcMain.on('window:drag-end', () => {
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
    persistConfig({
      ...config,
      windowBounds: { x: target.x, y: target.y }
    });
  });

  ipcMain.on('window:context-menu', () => {
    showWidgetContextMenu();
  });

  ipcMain.on('widget:crt-hover', (_event, payload) => {
    const hovered = Boolean(payload?.hovered);
    const state = payload?.state;
    flyoutCtrl.crtHovered = hovered;

    if (hovered) {
      if (flyoutCtrl.closeTimer) {
        clearTimeout(flyoutCtrl.closeTimer);
        flyoutCtrl.closeTimer = null;
      }
      if (flyoutWindow && !flyoutWindow.isDestroyed() && flyoutWindow.isVisible()) {
        return;
      }
      if (flyoutCtrl.openTimer) {
        clearTimeout(flyoutCtrl.openTimer);
      }
      const delayMs = state === 'timer' ? 420 : 140;
      flyoutCtrl.openTimer = setTimeout(() => {
        flyoutCtrl.openTimer = null;
        if (flyoutCtrl.crtHovered) {
          showFlyout({ focus: false });
        }
      }, delayMs);
    } else {
      if (flyoutCtrl.openTimer) {
        clearTimeout(flyoutCtrl.openTimer);
        flyoutCtrl.openTimer = null;
      }
      scheduleFlyoutClose(260);
    }
  });

  ipcMain.on('widget:crt-click', (_event, payload) => {
    if (flyoutCtrl.openTimer) {
      clearTimeout(flyoutCtrl.openTimer);
      flyoutCtrl.openTimer = null;
    }
    const state = payload?.state;
    if (state === 'timer' && flyoutWindow && !flyoutWindow.isDestroyed() && flyoutWindow.isVisible()) {
      hideFlyout();
      return;
    }
    showFlyout({ focus: true });
  });

  ipcMain.on('flyout:hover', (_event, hovered) => {
    flyoutCtrl.flyoutHovered = Boolean(hovered);
    if (flyoutCtrl.flyoutHovered) {
      if (flyoutCtrl.closeTimer) {
        clearTimeout(flyoutCtrl.closeTimer);
        flyoutCtrl.closeTimer = null;
      }
    } else {
      scheduleFlyoutClose(260);
    }
  });

  ipcMain.on('flyout:input-lock', (_event, locked) => {
    flyoutCtrl.inputLocked = Boolean(locked);
    if (flyoutCtrl.inputLocked && flyoutCtrl.closeTimer) {
      clearTimeout(flyoutCtrl.closeTimer);
      flyoutCtrl.closeTimer = null;
    } else if (!flyoutCtrl.inputLocked && !flyoutCtrl.crtHovered && !flyoutCtrl.flyoutHovered) {
      scheduleFlyoutClose(260);
    }
  });

  ipcMain.on('flyout:close', () => {
    hideFlyout();
  });

  ipcMain.on('flyout:state', (_event, snapshot) => {
    latestFlyoutState = snapshot;
    if (flyoutWindow && !flyoutWindow.isDestroyed()) {
      flyoutWindow.webContents.send('flyout:state', snapshot);
    }
    if (bridgeServer) {
      bridgeServer.broadcast('status', buildBridgeSnapshot());
    }
  });

  ipcMain.on('flyout:action', (_event, action) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('flyout:action', action);
    }
  });

  ipcMain.on('bridge:emit', (_event, payload) => {
    if (bridgeServer && payload?.eventName) {
      bridgeServer.broadcast(payload.eventName, payload.payload || {});
    }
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

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.productivity.gatodoro');
    }
    Menu.setApplicationMenu(null);
    configPath = path.join(app.getPath('userData'), 'config.json');
    config = loadConfig(configPath);
    registerIpcHandlers();
    createWindow();

    const isSmoke = process.argv.some((arg) => arg.startsWith('--smoke-'));
    if (!isSmoke) {
      createAppTray();
      applyToggleShortcut(config.toggleShortcut || 'Ctrl+Alt+G');
      bridgeServer = createBridgeServer({
        bridgeFilePath: getBridgeFilePath(app.getPath('appData')),
        getSnapshot: buildBridgeSnapshot,
        onCommand: handleBridgeCommand
      });
      bridgeServer.start().catch((err) => {
        console.error('Failed to start Gato bridge server:', err);
      });
    }
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
    if (bridgeServer) {
      bridgeServer.stop().catch(() => {});
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
