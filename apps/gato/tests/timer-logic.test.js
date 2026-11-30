const test = require('node:test');
const assert = require('node:assert/strict');
const {
  clampMinutes,
  createSession,
  formatMMSS,
  getSessionProgress,
  pauseSession,
  resumeSession,
  sanitizeTaskInput
} = require('../src/renderer/timer-logic');

test('clampMinutes constrains values to 1..180 and defaults invalid input to 25', () => {
  assert.equal(clampMinutes('25'), 25);
  assert.equal(clampMinutes('0'), 1);
  assert.equal(clampMinutes('-10'), 1);
  assert.equal(clampMinutes('999'), 180);
  assert.equal(clampMinutes('abc'), 25);
});

test('sanitizeTaskInput trims and caps at 80 characters', () => {
  assert.equal(sanitizeTaskInput('  study compilers  '), 'study compilers');
  const longText = 'a'.repeat(100);
  assert.equal(sanitizeTaskInput(longText), 'a'.repeat(80));
});

test('wall-clock countdown and pause/resume track elapsed time without drift', () => {
  const t0 = 1_000_000;
  let session = createSession(10, 'algorithms', t0);

  let progress = getSessionProgress(session, t0 + 120_000);
  assert.equal(formatMMSS(progress.remainingMs), '08:00');
  assert.equal(progress.elapsedMs, 120_000);
  assert.equal(progress.fraction, 0.2);

  // Pause for 5 minutes
  session = pauseSession(session, t0 + 120_000);
  const pausedProgress = getSessionProgress(session, t0 + 420_000);
  assert.equal(pausedProgress.isPaused, true);
  assert.equal(pausedProgress.elapsedMs, 120_000);
  assert.equal(formatMMSS(pausedProgress.remainingMs), '08:00');

  // Resume and run 3 more minutes (total active = 5m of 10m)
  session = resumeSession(session, t0 + 420_000);
  progress = getSessionProgress(session, t0 + 600_000);
  assert.equal(progress.isPaused, false);
  assert.equal(progress.elapsedMs, 300_000);
  assert.equal(formatMMSS(progress.remainingMs), '05:00');
  assert.equal(progress.fraction, 0.5);

  // Complete at 10m active
  progress = getSessionProgress(session, t0 + 900_000);
  assert.equal(progress.isComplete, true);
  assert.equal(formatMMSS(progress.remainingMs), '00:00');
  assert.equal(progress.fraction, 1);
});

test('createSession preserves linkedTask for focus mode and clears it for break mode', () => {
  const focus = createSession(25, 'Write bridge tests for Typewriter & Gato', 5000, {
    mode: 'focus',
    linkedTask: {
      planPath: 'C:\\Plans\\today.md',
      taskIndex: 2,
      fullText: 'Write bridge tests for Typewriter & Gato'
    }
  });
  assert.equal(focus.mode, 'focus');
  assert.equal(focus.task, 'Write bridge tests for Typewriter & Gato');
  assert.deepEqual(focus.linkedTask, {
    planPath: 'C:\\Plans\\today.md',
    taskIndex: 2,
    fullText: 'Write bridge tests for Typewriter & Gato'
  });

  const brk = createSession(5, 'ignored task', 5000, {
    mode: 'break',
    linkedTask: { planPath: 'C:\\Plans\\today.md', taskIndex: 2, fullText: 'x' }
  });
  assert.equal(brk.mode, 'break');
  assert.equal(brk.task, 'Break');
  assert.equal(brk.linkedTask, null);
});
