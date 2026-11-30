const fs = require('node:fs');
const path = require('node:path');

const VALID_THEMES = new Set(['ginger', 'classic', 'midnight']);

const DEFAULT_CONFIG = Object.freeze({
  logTarget: null,
  muted: false,
  lastMinutes: 25,
  theme: 'ginger',
  toggleShortcut: 'Ctrl+Alt+G',
  todayStats: null,
  windowBounds: null
});

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeLastMinutes(value) {
  const num = Number.parseInt(String(value ?? '').trim(), 10);
  if (!Number.isFinite(num)) {
    return DEFAULT_CONFIG.lastMinutes;
  }
  return Math.max(1, Math.min(180, num));
}

function normalizeTheme(value) {
  return typeof value === 'string' && VALID_THEMES.has(value) ? value : DEFAULT_CONFIG.theme;
}

function normalizeShortcut(value) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : DEFAULT_CONFIG.toggleShortcut;
}

function normalizeTodayStats(stats) {
  if (!stats || typeof stats !== 'object') {
    return null;
  }
  const date = typeof stats.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(stats.date) ? stats.date : null;
  const count = Number.isFinite(Number(stats.count)) ? Math.max(0, Math.floor(Number(stats.count))) : null;
  if (!date || count === null) {
    return null;
  }
  return { date, count };
}

function getTodayFocusCount(config, date = new Date()) {
  const today = getLocalDateKey(date);
  if (!config?.todayStats || config.todayStats.date !== today) {
    return 0;
  }
  return config.todayStats.count;
}

function incrementTodayStatsInConfig(config, date = new Date()) {
  const today = getLocalDateKey(date);
  const current = getTodayFocusCount(config, date);
  return {
    ...config,
    todayStats: { date: today, count: current + 1 }
  };
}

function isValidLogTarget(target) {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const validMode = target.mode === 'file' || target.mode === 'daily-folder';
  const validPath = typeof target.path === 'string' && target.path.trim().length > 0;
  return validMode && validPath;
}

function isValidWindowBounds(bounds) {
  return (
    bounds &&
    typeof bounds === 'object' &&
    Number.isFinite(bounds.x) &&
    Number.isFinite(bounds.y)
  );
}

function normalizeConfig(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    logTarget: isValidLogTarget(source.logTarget)
      ? { mode: source.logTarget.mode, path: source.logTarget.path.trim() }
      : null,
    muted: Boolean(source.muted),
    lastMinutes: normalizeLastMinutes(source.lastMinutes),
    theme: normalizeTheme(source.theme),
    toggleShortcut: normalizeShortcut(source.toggleShortcut),
    todayStats: normalizeTodayStats(source.todayStats),
    windowBounds: isValidWindowBounds(source.windowBounds)
      ? { x: Math.round(source.windowBounds.x), y: Math.round(source.windowBounds.y) }
      : null
  };
}

/**
 * Loads persisted Gato configuration from disk, returning safe defaults on missing or invalid JSON.
 */
function loadConfig(configPath) {
  try {
    if (!fs.existsSync(configPath)) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    return normalizeConfig(parsed);
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Persists Gato configuration atomically to the user config directory.
 */
function saveConfig(configPath, config) {
  const normalized = normalizeConfig(config);
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const tempPath = `${configPath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
  fs.renameSync(tempPath, configPath);
  return normalized;
}

module.exports = {
  DEFAULT_CONFIG,
  VALID_THEMES,
  getLocalDateKey,
  getTodayFocusCount,
  incrementTodayStatsInConfig,
  isValidLogTarget,
  loadConfig,
  normalizeConfig,
  saveConfig
};
