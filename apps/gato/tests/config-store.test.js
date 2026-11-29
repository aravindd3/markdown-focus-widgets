const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_CONFIG, loadConfig, saveConfig } = require('../src/main/config-store');

test('loadConfig returns defaults when config file does not exist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gato-cfg-'));
  try {
    const loaded = loadConfig(path.join(dir, 'missing.json'));
    assert.deepEqual(loaded, DEFAULT_CONFIG);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('saveConfig persists valid config and loadConfig restores it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gato-cfg-'));
  try {
    const file = path.join(dir, 'nested', 'config.json');
    const saved = saveConfig(file, {
      logTarget: { mode: 'daily-folder', path: 'C:\\Obsidian\\Daily' },
      muted: true,
      lastMinutes: 45,
      windowBounds: { x: 120.4, y: 80.7 }
    });
    assert.deepEqual(saved, {
      logTarget: { mode: 'daily-folder', path: 'C:\\Obsidian\\Daily' },
      muted: true,
      lastMinutes: 45,
      windowBounds: { x: 120, y: 81 }
    });
    assert.deepEqual(loadConfig(file), saved);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('loadConfig falls back safely on malformed JSON or invalid logTarget', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gato-cfg-'));
  try {
    const corrupt = path.join(dir, 'corrupt.json');
    fs.writeFileSync(corrupt, '{bad-json', 'utf8');
    assert.deepEqual(loadConfig(corrupt), DEFAULT_CONFIG);

    const invalidTarget = path.join(dir, 'invalid.json');
    fs.writeFileSync(
      invalidTarget,
      JSON.stringify({ logTarget: { mode: 'unknown', path: '' }, muted: true, lastMinutes: 999 }),
      'utf8'
    );
    assert.deepEqual(loadConfig(invalidTarget), {
      logTarget: null,
      muted: true,
      lastMinutes: 180,
      windowBounds: null
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
