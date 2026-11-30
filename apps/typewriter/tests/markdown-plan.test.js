const test = require('node:test');
const assert = require('node:assert/strict');
const {
  INVALID_PLAN_MESSAGE,
  appendSessionNoteToMarkdown,
  appendTaskToMarkdown,
  deleteTaskFromMarkdown,
  editTaskInMarkdown,
  normalizeTypedPlanInput,
  parsePlanMarkdown,
  restoreTaskLineInMarkdown,
  updateMarkdownTaskLine
} = require('../src/main/markdown-plan');

test('parsePlanMarkdown parses title, unsectioned tasks, sections, checkboxes, and strips done stamps', () => {
  const md = [
    '---',
    'tags: [study]',
    '---',
    '# Exam Lock-In',
    '',
    'Random intro note',
    '- [ ] Warm up flash cards',
    '',
    '## Algorithms',
    '- [x] Review DP notes (done 2026-11-29 22:10)',
    '- [X] Solve 3 graph problems',
    '',
    '```md',
    '# Not a title',
    '- [ ] Not a task',
    '```'
  ].join('\n');

  const parsed = parsePlanMarkdown(md);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.title, 'Exam Lock-In');
  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.sections[0].title, 'Algorithms');
  assert.equal(parsed.tasks.length, 3);

  assert.deepEqual(
    parsed.tasks.map((t) => ({
      index: t.index,
      text: t.text,
      done: t.done,
      sectionTitle: t.sectionTitle
    })),
    [
      { index: 0, text: 'Warm up flash cards', done: false, sectionTitle: null },
      { index: 1, text: 'Review DP notes', done: true, sectionTitle: 'Algorithms' },
      { index: 2, text: 'Solve 3 graph problems', done: true, sectionTitle: 'Algorithms' }
    ]
  );
});

test('parsePlanMarkdown rejects missing title or missing tasks', () => {
  assert.deepEqual(parsePlanMarkdown('- [ ] Orphan task'), {
    ok: false,
    error: INVALID_PLAN_MESSAGE
  });
  assert.deepEqual(parsePlanMarkdown('# Empty Plan\nJust notes here.'), {
    ok: false,
    error: INVALID_PLAN_MESSAGE
  });
});

test('updateMarkdownTaskLine checks and unchecks by flattened index while preserving unrelated lines and CRLF', () => {
  const md = '# Sprint\r\n\r\nIntro prose\r\n- [ ] Task A\r\n## Code\r\n- [X] Task B (done 2026-11-30 09:00)\r\n';
  const checked = updateMarkdownTaskLine(md, 0, true, '2026-11-30 16:05');
  assert.equal(
    checked,
    '# Sprint\r\n\r\nIntro prose\r\n- [x] Task A (done 2026-11-30 16:05)\r\n## Code\r\n- [X] Task B (done 2026-11-30 09:00)\r\n'
  );

  const unchecked = updateMarkdownTaskLine(checked, 1, false, '2026-11-30 16:06');
  assert.equal(
    unchecked,
    '# Sprint\r\n\r\nIntro prose\r\n- [x] Task A (done 2026-11-30 16:05)\r\n## Code\r\n- [ ] Task B\r\n'
  );
});

test('appendSessionNoteToMarkdown appends formatted block only when note is non-empty', () => {
  const md = '# Daily Plan\n- [x] Done task\n';
  assert.equal(appendSessionNoteToMarkdown(md, '   ', '2026-11-30 18:00'), md);

  const updated = appendSessionNoteToMarkdown(md, 'DP transitions clicked.', '2026-11-30 18:00');
  assert.equal(
    updated,
    '# Daily Plan\n- [x] Done task\n\n---\n**session note (2026-11-30 18:00):** DP transitions clicked.\n'
  );
});

test('appendTaskToMarkdown appends a new unchecked task cleanly', () => {
  const md = '# Daily Plan\r\n- [x] First task';
  const updated = appendTaskToMarkdown(md, 'Second quick task');
  assert.equal(updated, '# Daily Plan\r\n- [x] First task\r\n- [ ] Second quick task\r\n');
});

test('normalizeTypedPlanInput converts casual shorthand (#Title, -[Task], - Task) into valid Markdown', () => {
  const shorthand = '#EMBEDDED-C\n-[LEETCODE-2 QUESTIONS]\n-[BARE METAL CODING]\n#IOT\n- sensor test';
  const normalized = normalizeTypedPlanInput(shorthand);
  const parsed = parsePlanMarkdown(normalized);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.title, 'EMBEDDED-C');
  assert.deepEqual(
    parsed.tasks.map((t) => ({ text: t.text, section: t.sectionTitle })),
    [
      { text: 'LEETCODE-2 QUESTIONS', section: null },
      { text: 'BARE METAL CODING', section: null },
      { text: 'sensor test', section: 'IOT' }
    ]
  );

  const beginnerInput = '# Study Sprint\nRead chapter 1\n1. Solve two problems\n2) Review notes';
  const beginnerParsed = parsePlanMarkdown(normalizeTypedPlanInput(beginnerInput));
  assert.equal(beginnerParsed.ok, true);
  assert.equal(beginnerParsed.title, 'Study Sprint');
  assert.deepEqual(
    beginnerParsed.tasks.map((t) => t.text),
    ['Read chapter 1', 'Solve two problems', 'Review notes']
  );
});

test('editTaskInMarkdown updates task text while keeping checkbox and done stamp', () => {
  const md = '# Edit Test\r\n- [x] Old title (done 2026-11-30 10:00)\r\n- [ ] Second\r\n';
  const edited = editTaskInMarkdown(md, 0, 'Renamed task');
  assert.equal(
    edited,
    '# Edit Test\r\n- [x] Renamed task (done 2026-11-30 10:00)\r\n- [ ] Second\r\n'
  );
});

test('deleteTaskFromMarkdown removes task line, guards sole task, and restoreTaskLineInMarkdown restores it', () => {
  const md = '# Delete Test\n- [ ] First\n- [x] Second\n';
  const del = deleteTaskFromMarkdown(md, 0);
  assert.equal(del.ok, true);
  assert.equal(del.markdown, '# Delete Test\n- [x] Second\n');

  const blocked = deleteTaskFromMarkdown(del.markdown, 0);
  assert.equal(blocked.ok, false);

  const restored = restoreTaskLineInMarkdown(del.markdown, 0, del.removedLine);
  assert.equal(restored, md);
});
