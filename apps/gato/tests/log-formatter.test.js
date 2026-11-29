const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  appendLogLine,
  formatSessionLine,
  resolveLogFilePath
} = require('../src/main/log-formatter');

test('formatSessionLine formats completed session with task', () => {
  const date = new Date(2026, 10, 30, 9, 5);
  const line = formatSessionLine({
    completed: true,
    timestamp: date,
    plannedMinutes: 25,
    elapsedMs: 25 * 60 * 1000,
    task: 'OS lab report'
  });
  assert.equal(line, '- [x] 2026-11-30 09:05 — 25 min planned, 25:00 elapsed — "OS lab report" — completed #pomodoro');
});

test('formatSessionLine formats abandoned session without task', () => {
  const date = new Date(2026, 10, 30, 14, 30);
  const line = formatSessionLine({
    completed: false,
    timestamp: date,
    plannedMinutes: 45,
    elapsedMs: (4 * 60 + 12) * 1000,
    task: '   '
  });
  assert.equal(line, '- [ ] 2026-11-30 14:30 — 45 min planned, 04:12 elapsed — abandoned #pomodoro');
});

test('resolveLogFilePath supports single file and Obsidian daily notes folder', () => {
  const date = new Date(2026, 10, 30, 21, 0);
  assert.equal(
    resolveLogFilePath({ mode: 'file', path: 'D:\\Vault\\Pomodoro.md' }, date),
    'D:\\Vault\\Pomodoro.md'
  );
  assert.equal(
    resolveLogFilePath({ mode: 'daily-folder', path: 'D:\\Vault\\Daily' }, date),
    path.join('D:\\Vault\\Daily', '2026-11-30.md')
  );
});

test('appendLogLine creates missing directories/files and appends without overwriting', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gato-log-'));
  try {
    const file = path.join(dir, 'Vault', 'Daily', '2026-11-30.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '# Daily Note\n- [ ] Existing task', 'utf8'); // no trailing newline

    await appendLogLine(file, '- [x] 2026-11-30 10:00 — 25 min planned, 25:00 elapsed — completed');
    await appendLogLine(file, '- [ ] 2026-11-30 11:00 — 25 min planned, 05:00 elapsed — abandoned');

    const contents = fs.readFileSync(file, 'utf8');
    assert.equal(
      contents,
      '# Daily Note\n- [ ] Existing task\n- [x] 2026-11-30 10:00 — 25 min planned, 25:00 elapsed — completed\n- [ ] 2026-11-30 11:00 — 25 min planned, 05:00 elapsed — abandoned\n'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
