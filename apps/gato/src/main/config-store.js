const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CONFIG = Object.freeze({
  logTarget: null,
  muted: false,
  lastMinutes: 25,
  windowBounds: null
});

function normalizeLastMinutes(value) {
  const num = Number.parseInt(String(value ?? '').trim(), 10);
  if (!Number.isFinite(num)) {
    return DEFAULT_CONFIG.lastMinutes;
  }
  return Math.max(1, Math.min(180, num));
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
    return {
      logTarget: isValidLogTarget(parsed.logTarget)
        ? { mode: parsed.logTarget.mode, path: parsed.logTarget.path.trim() }
        : null,
      muted: Boolean(parsed.muted),
      lastMinutes: normalizeLastMinutes(parsed.lastMinutes),
      windowBounds: isValidWindowBounds(parsed.windowBounds)
        ? { x: Math.round(parsed.windowBounds.x), y: Math.round(parsed.windowBounds.y) }
        : null
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Persists Gato configuration atomically to the user config directory.
 */
function saveConfig(configPath, config) {
  const normalized = {
    logTarget: isValidLogTarget(config?.logTarget)
      ? { mode: config.logTarget.mode, path: config.logTarget.path.trim() }
      : null,
    muted: Boolean(config?.muted),
    lastMinutes: normalizeLastMinutes(config?.lastMinutes),
    windowBounds: isValidWindowBounds(config?.windowBounds)
      ? { x: Math.round(config.windowBounds.x), y: Math.round(config.windowBounds.y) }
      : null
  };

  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const tempPath = `${configPath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
  fs.renameSync(tempPath, configPath);
  return normalized;
}

module.exports = {
  DEFAULT_CONFIG,
  isValidLogTarget,
  loadConfig,
  saveConfig
};
