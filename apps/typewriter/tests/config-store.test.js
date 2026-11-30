const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_CONFIG, loadConfig, saveConfig } = require('../src/main/config-store');

test('loadConfig returns defaults when config file does not exist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-cfg-'));
  try {
    assert.deepEqual(loadConfig(path.join(dir, 'missing.json')), DEFAULT_CONFIG);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('saveConfig persists valid config and loadConfig restores it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-cfg-'));
  try {
    const file = path.join(dir, 'nested', 'config.json');
    const saved = saveConfig(file, {
      recordsDir: 'C:\\Obsidian\\Plans',
      activePlanPath: 'C:\\Obsidian\\Plans\\sprint.md',
      theme: 'classic',
      muted: true,
      toggleShortcut: 'Ctrl+Shift+T',
      windowBounds: { x: 40.6, y: 120.2 }
    });
    assert.deepEqual(saved, {
      recordsDir: 'C:\\Obsidian\\Plans',
      activePlanPath: 'C:\\Obsidian\\Plans\\sprint.md',
      theme: 'classic',
      muted: true,
      toggleShortcut: 'Ctrl+Shift+T',
      windowBounds: { x: 41, y: 120 }
    });
    assert.deepEqual(loadConfig(file), saved);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('loadConfig falls back safely on malformed JSON or invalid theme', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-cfg-'));
  try {
    const corrupt = path.join(dir, 'corrupt.json');
    fs.writeFileSync(corrupt, '{not-valid-json', 'utf8');
    assert.deepEqual(loadConfig(corrupt), DEFAULT_CONFIG);

    const invalidTheme = path.join(dir, 'bad-theme.json');
    fs.writeFileSync(
      invalidTheme,
      JSON.stringify({ recordsDir: '  ', theme: 'neon', muted: true }),
      'utf8'
    );
    assert.deepEqual(loadConfig(invalidTheme), {
      recordsDir: null,
      activePlanPath: null,
      theme: 'ginger',
      muted: true,
      toggleShortcut: 'Ctrl+Alt+T',
      windowBounds: null
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
