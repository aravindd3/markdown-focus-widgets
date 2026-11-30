const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { resolveGatoLaunchTarget } = require('../src/main/gato-launch');

test('resolveGatoLaunchTarget finds bundled Gatodoro.exe in combined NSIS install layout', () => {
  const execPath = path.join('C:', 'Users', 'test', 'AppData', 'Local', 'Programs', 'Gatodoro & Typewriter', 'Typewriter.exe');
  const expected = path.join(path.dirname(execPath), 'gatodoro', 'Gatodoro.exe');
  const target = resolveGatoLaunchTarget({
    isPackaged: true,
    execPath,
    appPath: path.join(path.dirname(execPath), 'resources', 'app.asar'),
    existsSync: (p) => p === expected
  });

  assert.deepEqual(target, {
    command: expected,
    args: ['--from-bridge']
  });
});

test('resolveGatoLaunchTarget finds sibling Gatodoro.exe in portable ZIP layout', () => {
  const execPath = path.join('D:', 'Portable', 'Typewriter', 'Typewriter.exe');
  const expected = path.join('D:', 'Portable', 'Gatodoro', 'Gatodoro.exe');
  const target = resolveGatoLaunchTarget({
    isPackaged: true,
    execPath,
    appPath: path.join(path.dirname(execPath), 'resources', 'app.asar'),
    existsSync: (p) => p === expected
  });

  assert.deepEqual(target, {
    command: expected,
    args: ['--from-bridge']
  });
});

test('resolveGatoLaunchTarget launches workspace gato directory in dev mode', () => {
  const appPath = path.join('C:', 'repo', 'apps', 'typewriter');
  const execPath = path.join('C:', 'repo', 'node_modules', 'electron', 'dist', 'electron.exe');
  const expectedPkg = path.join('C:', 'repo', 'apps', 'gato', 'package.json');

  const target = resolveGatoLaunchTarget({
    isPackaged: false,
    execPath,
    appPath,
    existsSync: (p) => p === expectedPkg
  });

  assert.deepEqual(target, {
    command: execPath,
    args: [path.join('C:', 'repo', 'apps', 'gato'), '--from-bridge']
  });
});
