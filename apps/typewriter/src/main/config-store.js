const fs = require('node:fs');
const path = require('node:path');

const VALID_THEMES = new Set(['ginger', 'classic', 'midnight']);

const DEFAULT_CONFIG = Object.freeze({
  recordsDir: null,
  activePlanPath: null,
  theme: 'ginger',
  muted: false,
  toggleShortcut: 'Ctrl+Alt+T',
  windowBounds: null
});

function normalizeString(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function normalizeTheme(value) {
  return typeof value === 'string' && VALID_THEMES.has(value) ? value : DEFAULT_CONFIG.theme;
}

function isValidWindowBounds(bounds) {
  return (
    bounds &&
    typeof bounds === 'object' &&
    Number.isFinite(bounds.x) &&
    Number.isFinite(bounds.y)
  );
}

function normalizeShortcut(value) {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : DEFAULT_CONFIG.toggleShortcut;
}

function normalizeConfig(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    recordsDir: normalizeString(source.recordsDir),
    activePlanPath: normalizeString(source.activePlanPath),
    theme: normalizeTheme(source.theme),
    muted: Boolean(source.muted),
    toggleShortcut: normalizeShortcut(source.toggleShortcut),
    windowBounds: isValidWindowBounds(source.windowBounds)
      ? { x: Math.round(source.windowBounds.x), y: Math.round(source.windowBounds.y) }
      : null
  };
}

/**
 * Loads persisted Typewriter configuration from disk, returning safe defaults on missing or invalid JSON.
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
 * Persists Typewriter configuration atomically to the user config directory.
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
  loadConfig,
  normalizeConfig,
  saveConfig
};
