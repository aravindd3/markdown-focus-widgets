const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  appendTaskToStoredPlan,
  deleteTaskFromStoredPlan,
  discardStoredPlan,
  editTaskInStoredPlan,
  getSidecarPath,
  importPlanFromFile,
  importPlanFromText,
  incrementTaskPomodoro,
  isPathInsideDir,
  listRecentPlans,
  loadPlanFromStoredPath,
  reorderTaskInStoredPlan,
  restoreDeletedTaskInStoredPlan,
  slugifyTitle,
  togglePlanTask
} = require('../src/main/plan-storage');

test('slugifyTitle builds hyphenated filename and falls back for non-ASCII titles', () => {
  const date = new Date(2026, 10, 30, 15, 45, 12);
  assert.equal(slugifyTitle('OS Lab & Compilers!', date), 'os-lab-compilers.md');
  assert.equal(slugifyTitle('🚀🔥', date), 'plan-20261130-154512.md');
});

test('importPlanFromFile copies external files without modifying source and avoids collisions', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-store-'));
  try {
    const externalDir = path.join(rootDir, 'external');
    const recordsDir = path.join(rootDir, 'records');
    fs.mkdirSync(externalDir, { recursive: true });
    fs.mkdirSync(recordsDir, { recursive: true });

    const sourceFile = path.join(externalDir, 'study.md');
    const content = '# Study Plan\n- [ ] Read chapter 4\n- [ ] Solve exercises\n';
    fs.writeFileSync(sourceFile, content, 'utf8');

    const first = await importPlanFromFile(sourceFile, recordsDir, new Date(2026, 10, 30, 10, 0, 0));
    assert.equal(first.ok, true);
    assert.equal(path.basename(first.planPath), 'study.md');
    assert.equal(isPathInsideDir(first.planPath, recordsDir), true);

    const second = await importPlanFromFile(sourceFile, recordsDir, new Date(2026, 10, 30, 10, 0, 1));
    assert.equal(second.ok, true);
    assert.notEqual(second.planPath, first.planPath);
    assert.match(path.basename(second.planPath), /^study-20261130-100001\.md$/);

    // Mutating stored plan never mutates external original
    await togglePlanTask(first.planPath, 0, true, new Date(2026, 10, 30, 10, 5, 0));
    assert.equal(fs.readFileSync(sourceFile, 'utf8'), content);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('importPlanFromFile links plans already inside recordsDir in-place without duplicating', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-inplace-'));
  try {
    const obsidianPlansDir = path.join(rootDir, 'Obsidian', 'Plans');
    fs.mkdirSync(obsidianPlansDir, { recursive: true });

    const inVaultPlan = path.join(obsidianPlansDir, 'today.md');
    fs.writeFileSync(inVaultPlan, '# Today\n- [ ] Ship Phase 2\n', 'utf8');

    const session = await importPlanFromFile(inVaultPlan, obsidianPlansDir);
    assert.equal(session.ok, true);
    assert.equal(path.resolve(session.planPath), path.resolve(inVaultPlan));

    await togglePlanTask(session.planPath, 0, true, new Date(2026, 10, 30, 16, 10));
    const mdAfter = fs.readFileSync(inVaultPlan, 'utf8');
    assert.match(mdAfter, /- \[x\] Ship Phase 2 \(done 2026-11-30 16:10\)/);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('sidecar is authoritative on reopen, survives item-count mismatch, and detects alreadyCompletedOnLoad', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-sidecar-'));
  try {
    const pasted = await importPlanFromText(
      '# Sidecar Test\n- [ ] Task 1\n- [ ] Task 2\n',
      rootDir,
      new Date(2026, 10, 30, 11, 0, 0)
    );
    assert.equal(pasted.ok, true);
    assert.equal(pasted.alreadyCompletedOnLoad, false);

    // Toggle task 0 -> done, task 1 -> done
    await togglePlanTask(pasted.planPath, 0, true, new Date(2026, 10, 30, 11, 5, 0));
    await togglePlanTask(pasted.planPath, 1, true, new Date(2026, 10, 30, 11, 6, 0));

    // Reopening completed plan marks alreadyCompletedOnLoad = true
    const reopenedDone = await loadPlanFromStoredPath(pasted.planPath);
    assert.equal(reopenedDone.ok, true);
    assert.equal(reopenedDone.allDone, true);
    assert.equal(reopenedDone.alreadyCompletedOnLoad, true);

    // Simulate sidecar differing from markdown + new task appended in Obsidian
    const sidecarPath = getSidecarPath(pasted.planPath);
    fs.writeFileSync(
      sidecarPath,
      JSON.stringify({
        planPath: pasted.planPath,
        tasks: [
          { index: 0, done: false, at: null },
          { index: 1, done: true, at: '2026-11-30T05:36:00.000Z' }
        ]
      }),
      'utf8'
    );
    fs.writeFileSync(
      pasted.planPath,
      '# Sidecar Test\n- [x] Task 1\n- [ ] Task 2\n- [ ] Task 3\n',
      'utf8'
    );

    const reconciled = await loadPlanFromStoredPath(pasted.planPath);
    assert.equal(reconciled.ok, true);
    assert.equal(reconciled.tasks.length, 3);
    assert.equal(reconciled.tasks[0].done, false); // sidecar wins
    assert.equal(reconciled.tasks[1].done, true); // sidecar wins
    assert.equal(reconciled.tasks[2].done, false); // new task initialized from markdown
    assert.equal(reconciled.alreadyCompletedOnLoad, false);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('discardStoredPlan deletes plan + sidecar inside recordsDir and refuses paths outside recordsDir', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-discard-'));
  try {
    const recordsDir = path.join(rootDir, 'records');
    const siblingDir = path.join(rootDir, 'records-evil');
    fs.mkdirSync(recordsDir, { recursive: true });
    fs.mkdirSync(siblingDir, { recursive: true });

    const created = await importPlanFromText('# Temp\n- [ ] One\n', recordsDir);
    assert.equal(fs.existsSync(created.planPath), true);
    assert.equal(fs.existsSync(created.sidecarPath), true);

    await discardStoredPlan(created.planPath, recordsDir);
    assert.equal(fs.existsSync(created.planPath), false);
    assert.equal(fs.existsSync(created.sidecarPath), false);

    const outsideFile = path.join(siblingDir, 'keep.md');
    fs.writeFileSync(outsideFile, '# Keep\n- [ ] Stay\n', 'utf8');
    await assert.rejects(() => discardStoredPlan(outsideFile, recordsDir), /outside/i);
    assert.equal(fs.existsSync(outsideFile), true);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('appendTaskToStoredPlan appends task to both markdown and sidecar', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-append-'));
  try {
    const created = await importPlanFromText('# Quick Add\n- [x] First\n', rootDir);
    assert.equal(created.allDone, true);

    const updated = await appendTaskToStoredPlan(created.planPath, 'New dynamic task');
    assert.equal(updated.ok, true);
    assert.equal(updated.totalCount, 2);
    assert.equal(updated.completedCount, 1);
    assert.equal(updated.allDone, false);
    assert.match(fs.readFileSync(created.planPath, 'utf8'), /- \[ \] New dynamic task/);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('appendTaskToStoredPlan inserts into specific section and reorderTaskInStoredPlan moves tasks + sidecar', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-reorder-'));
  try {
    const created = await importPlanFromText(
      '# Reorder Plan\n## Alpha\n- [x] A1\n## Beta\n- [ ] B1\n- [ ] B2\n',
      rootDir
    );

    const withInserted = await appendTaskToStoredPlan(created.planPath, 'A2', {
      sectionIndex: 0,
      position: 'end'
    });
    assert.deepEqual(
      withInserted.tasks.map((t) => ({ text: t.text, done: t.done, sec: t.sectionTitle })),
      [
        { text: 'A1', done: true, sec: 'Alpha' },
        { text: 'A2', done: false, sec: 'Alpha' },
        { text: 'B1', done: false, sec: 'Beta' },
        { text: 'B2', done: false, sec: 'Beta' }
      ]
    );

    // Slide B2 (index 3) up to index 1 (before A2)
    const reordered = await reorderTaskInStoredPlan(created.planPath, 3, 1);
    assert.deepEqual(
      reordered.tasks.map((t) => ({ text: t.text, done: t.done })),
      [
        { text: 'A1', done: true },
        { text: 'B2', done: false },
        { text: 'A2', done: false },
        { text: 'B1', done: false }
      ]
    );

    const sidecar = JSON.parse(fs.readFileSync(reordered.sidecarPath, 'utf8'));
    assert.deepEqual(
      sidecar.tasks.map((t) => t.done),
      [true, false, false, false]
    );
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('editTaskInStoredPlan, deleteTaskFromStoredPlan, restoreDeletedTaskInStoredPlan, and incrementTaskPomodoro sync markdown and sidecar', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-p3-'));
  try {
    const created = await importPlanFromText('# Focus Plan\n- [ ] Task One\n- [ ] Task Two\n', rootDir);

    // Increment pomodoro count on task 0 & verify it survives edit and toggle
    const withPomo = await incrementTaskPomodoro(created.planPath, 0);
    assert.equal(withPomo.tasks[0].pomodoros, 1);

    const edited = await editTaskInStoredPlan(created.planPath, 0, 'Task One Updated');
    assert.equal(edited.tasks[0].text, 'Task One Updated');
    assert.equal(edited.tasks[0].pomodoros, 1);

    const deleted = await deleteTaskFromStoredPlan(created.planPath, 0);
    assert.equal(deleted.ok, true);
    assert.equal(deleted.tasks.length, 1);
    assert.equal(deleted.tasks[0].text, 'Task Two');

    const restored = await restoreDeletedTaskInStoredPlan(created.planPath, deleted.deletedTask);
    assert.equal(restored.ok, true);
    assert.equal(restored.tasks.length, 2);
    assert.equal(restored.tasks[0].text, 'Task One Updated');
    assert.equal(restored.tasks[0].pomodoros, 1);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('listRecentPlans returns valid plans sorted by most recent modification time', async () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-recent-'));
  try {
    const older = await importPlanFromText('# Older Plan\n- [x] Done\n', rootDir);
    const newer = await importPlanFromText('# Newer Plan\n- [ ] First\n- [x] Second\n', rootDir);
    fs.writeFileSync(path.join(rootDir, 'not-a-plan.md'), 'Just prose without tasks.', 'utf8');

    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(older.planPath, past, past);

    const recent = await listRecentPlans(rootDir, 5);
    assert.equal(recent.length, 2);
    assert.equal(recent[0].title, 'Newer Plan');
    assert.equal(recent[0].completedCount, 1);
    assert.equal(recent[0].totalCount, 2);
    assert.equal(recent[1].title, 'Older Plan');
    assert.equal(recent[1].allDone, true);
    assert.equal(newer.planPath, recent[0].planPath);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});
