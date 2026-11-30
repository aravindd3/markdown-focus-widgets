const fs = require('node:fs/promises');
const path = require('node:path');
const {
  INVALID_PLAN_MESSAGE,
  appendSessionNoteToMarkdown,
  appendTaskToMarkdown,
  deleteTaskFromMarkdown,
  editTaskInMarkdown,
  formatFileTimestamp,
  formatLocalTimestamp,
  moveTaskInMarkdown,
  parsePlanMarkdown,
  restoreTaskLineInMarkdown,
  updateMarkdownTaskLine
} = require('./markdown-plan');

const TRANSIENT_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withLockRetry(fn, { retries = 4, delayMs = 100 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      if (!TRANSIENT_CODES.has(err?.code) || attempt === retries) {
        throw err;
      }
      await sleep(delayMs * (attempt + 1));
    }
  }
  return undefined;
}

async function writeTextAtomic(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await withLockRetry(() => fs.writeFile(tempPath, content, 'utf8'));
    await withLockRetry(() => fs.rename(tempPath, filePath));
  } catch (err) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ensures targetPath lies strictly inside dirPath (case-insensitive on Windows).
 */
function isPathInsideDir(targetPath, dirPath) {
  if (typeof targetPath !== 'string' || typeof dirPath !== 'string') {
    return false;
  }
  if (!targetPath.trim() || !dirPath.trim()) {
    return false;
  }

  let resolvedDir = path.resolve(dirPath);
  let resolvedTarget = path.resolve(targetPath);
  if (process.platform === 'win32') {
    resolvedDir = resolvedDir.toLowerCase();
    resolvedTarget = resolvedTarget.toLowerCase();
  }

  const relative = path.relative(resolvedDir, resolvedTarget);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/**
 * Generates a lowercase hyphenated filename from a plan title, falling back to plan-{timestamp}.md.
 */
function slugifyTitle(title, date = new Date()) {
  const slug = String(title ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (slug) {
    return `${slug}.md`;
  }
  return `plan-${formatFileTimestamp(date)}.md`;
}

function sanitizeFilename(rawName, date = new Date()) {
  const base = path.basename(String(rawName ?? '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').trim();
  if (!base || base === '.' || base === '..') {
    return `plan-${formatFileTimestamp(date)}.md`;
  }
  return base.toLowerCase().endsWith('.md') ? base : `${base}.md`;
}

/**
 * Resolves a non-colliding path inside recordsDir, adding a timestamp suffix when needed.
 */
async function resolveUniqueFilePath(recordsDir, preferredFilename, date = new Date()) {
  const safeName = sanitizeFilename(preferredFilename, date);
  const directPath = path.join(recordsDir, safeName);
  if (!(await pathExists(directPath))) {
    return directPath;
  }

  const ext = path.extname(safeName) || '.md';
  const stem = safeName.slice(0, safeName.length - ext.length);
  const stamp = formatFileTimestamp(date);

  let candidate = path.join(recordsDir, `${stem}-${stamp}${ext}`);
  let counter = 2;
  while (await pathExists(candidate)) {
    candidate = path.join(recordsDir, `${stem}-${stamp}-${counter}${ext}`);
    counter += 1;
  }
  return candidate;
}

/**
 * Computes the matching {plan-name}.progress.json sidecar path beside a stored plan file.
 */
function getSidecarPath(storedPlanPath) {
  if (/\.md$/i.test(storedPlanPath)) {
    return storedPlanPath.replace(/\.md$/i, '.progress.json');
  }
  return `${storedPlanPath}.progress.json`;
}

function parsedDoneTimestampToIso(doneTimestamp, fallbackIso) {
  if (!doneTimestamp) {
    return fallbackIso;
  }
  const match = doneTimestamp.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
  if (!match) {
    return fallbackIso;
  }
  const parsed = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    0,
    0
  );
  return Number.isNaN(parsed.getTime()) ? fallbackIso : parsed.toISOString();
}

function normalizePomodoros(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

function buildSidecarPayload(storedPlanPath, taskEntries) {
  return {
    planPath: storedPlanPath,
    tasks: taskEntries.map((entry, index) => ({
      index,
      done: Boolean(entry.done),
      at: entry.done ? entry.at || null : null,
      pomodoros: normalizePomodoros(entry.pomodoros)
    }))
  };
}

function buildPlanSession(storedPlanPath, sidecarPath, parsedPlan, sidecarTasks) {
  const tasks = parsedPlan.tasks.map((task, idx) => {
    const state = sidecarTasks[idx] || { done: false, at: null, pomodoros: 0 };
    return {
      index: idx,
      text: task.text,
      done: Boolean(state.done),
      at: state.done ? state.at || null : null,
      pomodoros: normalizePomodoros(state.pomodoros),
      sectionIndex: task.sectionIndex,
      sectionTitle: task.sectionTitle
    };
  });

  const sections = [];
  const sectionBuckets = new Map();

  for (const task of tasks) {
    const key = task.sectionIndex === null ? '__root__' : String(task.sectionIndex);
    if (!sectionBuckets.has(key)) {
      const bucket = {
        key,
        index: task.sectionIndex,
        title: task.sectionTitle,
        tasks: [],
        allDone: false
      };
      sectionBuckets.set(key, bucket);
      sections.push(bucket);
    }
    sectionBuckets.get(key).tasks.push(task);
  }

  for (const bucket of sections) {
    bucket.allDone = bucket.tasks.length > 0 && bucket.tasks.every((item) => item.done);
  }

  const completedCount = tasks.filter((item) => item.done).length;
  const totalCount = tasks.length;
  const allDone = totalCount > 0 && completedCount === totalCount;

  return {
    ok: true,
    planPath: storedPlanPath,
    sidecarPath,
    title: parsedPlan.title,
    sections,
    tasks,
    completedCount,
    totalCount,
    allDone,
    alreadyCompletedOnLoad: allDone
  };
}

/**
 * Loads a stored Markdown plan and reconciles it with its authoritative .progress.json sidecar.
 */
async function loadPlanFromStoredPath(storedPlanPath, { preferMarkdown = false, now = new Date() } = {}) {
  let markdownText;
  try {
    markdownText = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      missing: err?.code === 'ENOENT',
      error: err?.code === 'ENOENT' ? 'Stored plan file not found.' : err.message
    };
  }

  const parsedPlan = parsePlanMarkdown(markdownText);
  if (!parsedPlan.ok) {
    return { ok: false, error: parsedPlan.error };
  }

  const sidecarPath = getSidecarPath(storedPlanPath);
  const nowIso = now.toISOString();
  let sidecarData = null;

  if (!preferMarkdown) {
    try {
      const rawSidecar = await withLockRetry(() => fs.readFile(sidecarPath, 'utf8'));
      const candidate = JSON.parse(rawSidecar);
      if (candidate && Array.isArray(candidate.tasks)) {
        sidecarData = candidate;
      }
    } catch {
      sidecarData = null;
    }
  }

  let needsSidecarWrite = !sidecarData;
  const reconciledTasks = parsedPlan.tasks.map((task, idx) => {
    const sidecarEntry =
      sidecarData && idx < sidecarData.tasks.length && sidecarData.tasks[idx] && typeof sidecarData.tasks[idx] === 'object'
        ? sidecarData.tasks[idx]
        : null;

    if (sidecarEntry) {
      const done = Boolean(sidecarEntry.done);
      const at = done ? (typeof sidecarEntry.at === 'string' && sidecarEntry.at ? sidecarEntry.at : null) : null;
      const pomodoros = normalizePomodoros(sidecarEntry.pomodoros);
      return { index: idx, done, at, pomodoros };
    }

    needsSidecarWrite = true;
    const done = Boolean(task.done);
    const at = done ? parsedDoneTimestampToIso(task.doneTimestamp, nowIso) : null;
    return { index: idx, done, at, pomodoros: 0 };
  });

  if (sidecarData && (sidecarData.tasks.length !== parsedPlan.tasks.length || sidecarData.planPath !== storedPlanPath)) {
    needsSidecarWrite = true;
  }

  if (needsSidecarWrite) {
    const payload = buildSidecarPayload(storedPlanPath, reconciledTasks);
    await writeTextAtomic(sidecarPath, JSON.stringify(payload, null, 2));
  }

  return buildPlanSession(storedPlanPath, sidecarPath, parsedPlan, reconciledTasks);
}

/**
 * Lists valid .md plans inside recordsDir sorted by most recently modified first.
 */
async function listRecentPlans(recordsDir, limit = 8) {
  if (!recordsDir || typeof recordsDir !== 'string') {
    return [];
  }

  let dirEntries;
  try {
    dirEntries = await fs.readdir(recordsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const mdFiles = dirEntries.filter((entry) => entry.isFile() && /\.md$/i.test(entry.name));
  const candidates = await Promise.all(
    mdFiles.map(async (entry) => {
      const fullPath = path.join(recordsDir, entry.name);
      try {
        const stat = await fs.stat(fullPath);
        const raw = await fs.readFile(fullPath, 'utf8');
        const parsed = parsePlanMarkdown(raw);
        if (!parsed.ok) {
          return null;
        }

        let completedCount = parsed.tasks.filter((t) => t.done).length;
        const totalCount = parsed.tasks.length;
        try {
          const sidecarRaw = await fs.readFile(getSidecarPath(fullPath), 'utf8');
          const sidecar = JSON.parse(sidecarRaw);
          if (sidecar && Array.isArray(sidecar.tasks) && sidecar.tasks.length === totalCount) {
            completedCount = sidecar.tasks.filter((t) => Boolean(t?.done)).length;
          }
        } catch {
          // Use markdown counts when no sidecar exists yet.
        }

        return {
          planPath: fullPath,
          filename: entry.name,
          title: parsed.title,
          completedCount,
          totalCount,
          allDone: totalCount > 0 && completedCount === totalCount,
          mtimeMs: stat.mtimeMs
        };
      } catch {
        return null;
      }
    })
  );

  return candidates
    .filter(Boolean)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, Math.max(1, limit));
}

/**
 * Imports a .md file into recordsDir: opens in-place if already inside recordsDir, otherwise copies without touching the source.
 */
async function importPlanFromFile(sourcePath, recordsDir, date = new Date()) {
  if (!recordsDir) {
    throw new Error('No records directory configured.');
  }
  await fs.mkdir(recordsDir, { recursive: true });

  const resolvedSource = path.resolve(sourcePath);
  let rawMarkdown;
  try {
    rawMarkdown = await withLockRetry(() => fs.readFile(resolvedSource, 'utf8'));
  } catch {
    return { ok: false, error: INVALID_PLAN_MESSAGE };
  }
  const parsed = parsePlanMarkdown(rawMarkdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  let storedPlanPath = resolvedSource;
  if (!isPathInsideDir(resolvedSource, recordsDir)) {
    storedPlanPath = await resolveUniqueFilePath(recordsDir, path.basename(resolvedSource), date);
    await writeTextAtomic(storedPlanPath, rawMarkdown);
  }

  return loadPlanFromStoredPath(storedPlanPath, { now: date });
}

/**
 * Imports pasted Markdown text into a new collision-safe .md file inside recordsDir.
 */
async function importPlanFromText(markdownText, recordsDir, date = new Date()) {
  if (!recordsDir) {
    throw new Error('No records directory configured.');
  }
  await fs.mkdir(recordsDir, { recursive: true });

  const parsed = parsePlanMarkdown(markdownText);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const preferredName = slugifyTitle(parsed.title, date);
  const storedPlanPath = await resolveUniqueFilePath(recordsDir, preferredName, date);
  await writeTextAtomic(storedPlanPath, String(markdownText));

  return loadPlanFromStoredPath(storedPlanPath, { now: date });
}

/**
 * Persists a task completion toggle immediately to both the .progress.json sidecar and the stored .md file.
 */
async function togglePlanTask(storedPlanPath, flattenedIndex, checked, now = new Date()) {
  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }

  if (flattenedIndex < 0 || flattenedIndex >= session.tasks.length) {
    return { ok: false, error: 'Task index out of bounds.' };
  }

  const nextChecked = Boolean(checked);
  const isoAt = nextChecked ? now.toISOString() : null;
  const nextEntries = session.tasks.map((task, idx) =>
    idx === flattenedIndex
      ? { index: idx, done: nextChecked, at: isoAt, pomodoros: task.pomodoros }
      : { index: idx, done: task.done, at: task.at, pomodoros: task.pomodoros }
  );

  const sidecarPayload = buildSidecarPayload(storedPlanPath, nextEntries);
  await writeTextAtomic(session.sidecarPath, JSON.stringify(sidecarPayload, null, 2));

  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const updatedMarkdown = updateMarkdownTaskLine(
    currentMarkdown,
    flattenedIndex,
    nextChecked,
    formatLocalTimestamp(now)
  );
  await writeTextAtomic(storedPlanPath, updatedMarkdown);

  const parsed = parsePlanMarkdown(updatedMarkdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const updatedSession = buildPlanSession(storedPlanPath, session.sidecarPath, parsed, nextEntries);
  return { ...updatedSession, alreadyCompletedOnLoad: false };
}

/**
 * Appends a new unchecked task to the stored .md file (at end, top, or inside a section) and updates its sidecar.
 */
async function appendTaskToStoredPlan(
  storedPlanPath,
  taskText,
  { sectionIndex = null, position = 'end', now = new Date() } = {}
) {
  const cleaned = String(taskText ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!cleaned) {
    return { ok: false, error: 'Task text cannot be empty.' };
  }

  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }

  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const updatedMarkdown = appendTaskToMarkdown(currentMarkdown, cleaned, {
    sectionIndex,
    position
  });
  await writeTextAtomic(storedPlanPath, updatedMarkdown);

  const parsed = parsePlanMarkdown(updatedMarkdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const oldEntries = session.tasks.map((t) => ({
    done: t.done,
    at: t.at,
    pomodoros: t.pomodoros
  }));
  let insertIdx = oldEntries.length;
  if (sectionIndex !== null && sectionIndex !== undefined) {
    const sectionTasks = session.tasks.filter((t) => t.sectionIndex === sectionIndex);
    if (sectionTasks.length > 0) {
      insertIdx =
        position === 'top'
          ? sectionTasks[0].index
          : sectionTasks[sectionTasks.length - 1].index + 1;
    } else {
      const firstAfter = session.tasks.find(
        (t) => t.sectionIndex !== null && t.sectionIndex > sectionIndex
      );
      insertIdx = firstAfter ? firstAfter.index : oldEntries.length;
    }
  } else if (position === 'top') {
    insertIdx = 0;
  }

  const nextEntries = [...oldEntries];
  nextEntries.splice(insertIdx, 0, { done: false, at: null, pomodoros: 0 });
  const normalizedEntries = nextEntries.map((entry, idx) => ({
    index: idx,
    done: entry.done,
    at: entry.at,
    pomodoros: entry.pomodoros
  }));

  await writeTextAtomic(
    session.sidecarPath,
    JSON.stringify(buildSidecarPayload(storedPlanPath, normalizedEntries), null, 2)
  );

  const updatedSession = buildPlanSession(
    storedPlanPath,
    session.sidecarPath,
    parsed,
    normalizedEntries
  );
  return { ...updatedSession, alreadyCompletedOnLoad: false };
}

/**
 * Reorders a task inside the stored .md file and updates its .progress.json sidecar to match.
 */
async function reorderTaskInStoredPlan(storedPlanPath, fromIndex, toIndex, now = new Date()) {
  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }

  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= session.tasks.length ||
    toIndex >= session.tasks.length
  ) {
    return { ...session, alreadyCompletedOnLoad: false };
  }

  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const updatedMarkdown = moveTaskInMarkdown(currentMarkdown, fromIndex, toIndex);
  await writeTextAtomic(storedPlanPath, updatedMarkdown);

  const parsed = parsePlanMarkdown(updatedMarkdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const nextEntries = session.tasks.map((t) => ({
    done: t.done,
    at: t.at,
    pomodoros: t.pomodoros
  }));
  const [moved] = nextEntries.splice(fromIndex, 1);
  nextEntries.splice(toIndex, 0, moved);
  const normalizedEntries = nextEntries.map((entry, idx) => ({
    index: idx,
    done: entry.done,
    at: entry.at,
    pomodoros: entry.pomodoros
  }));

  await writeTextAtomic(
    session.sidecarPath,
    JSON.stringify(buildSidecarPayload(storedPlanPath, normalizedEntries), null, 2)
  );

  const updatedSession = buildPlanSession(
    storedPlanPath,
    session.sidecarPath,
    parsed,
    normalizedEntries
  );
  return { ...updatedSession, alreadyCompletedOnLoad: false };
}

/**
 * Updates a task's text inline inside the stored .md file while preserving sidecar progress & pomodoros.
 */
async function editTaskInStoredPlan(storedPlanPath, flattenedIndex, newText, now = new Date()) {
  const cleaned = String(newText ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!cleaned) {
    return { ok: false, error: 'Task text cannot be empty.' };
  }

  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }
  if (flattenedIndex < 0 || flattenedIndex >= session.tasks.length) {
    return { ok: false, error: 'Task index out of bounds.' };
  }

  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const updatedMarkdown = editTaskInMarkdown(currentMarkdown, flattenedIndex, cleaned);
  await writeTextAtomic(storedPlanPath, updatedMarkdown);

  const parsed = parsePlanMarkdown(updatedMarkdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const entries = session.tasks.map((t, idx) => ({
    index: idx,
    done: t.done,
    at: t.at,
    pomodoros: t.pomodoros
  }));
  const updatedSession = buildPlanSession(storedPlanPath, session.sidecarPath, parsed, entries);
  return { ...updatedSession, alreadyCompletedOnLoad: false };
}

/**
 * Deletes a task line from the stored .md file and re-indexes its .progress.json sidecar.
 */
async function deleteTaskFromStoredPlan(storedPlanPath, flattenedIndex, now = new Date()) {
  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }
  if (flattenedIndex < 0 || flattenedIndex >= session.tasks.length) {
    return { ok: false, error: 'Task index out of bounds.' };
  }

  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const deletion = deleteTaskFromMarkdown(currentMarkdown, flattenedIndex);
  if (!deletion.ok) {
    return { ok: false, error: deletion.error };
  }

  await writeTextAtomic(storedPlanPath, deletion.markdown);
  const parsed = parsePlanMarkdown(deletion.markdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const removedTask = session.tasks[flattenedIndex];
  const remaining = session.tasks
    .filter((_, idx) => idx !== flattenedIndex)
    .map((t, idx) => ({
      index: idx,
      done: t.done,
      at: t.at,
      pomodoros: t.pomodoros
    }));

  await writeTextAtomic(
    session.sidecarPath,
    JSON.stringify(buildSidecarPayload(storedPlanPath, remaining), null, 2)
  );

  const updatedSession = buildPlanSession(storedPlanPath, session.sidecarPath, parsed, remaining);
  return {
    ...updatedSession,
    alreadyCompletedOnLoad: false,
    deletedTask: {
      index: flattenedIndex,
      done: removedTask.done,
      at: removedTask.at,
      pomodoros: removedTask.pomodoros,
      rawLine: deletion.removedLine
    }
  };
}

/**
 * Restores a previously deleted task line and its sidecar metadata (used for Ctrl+Z undo).
 */
async function restoreDeletedTaskInStoredPlan(storedPlanPath, deletedTask, now = new Date()) {
  if (!deletedTask || typeof deletedTask.rawLine !== 'string') {
    return { ok: false, error: 'Nothing to restore.' };
  }

  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }

  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const updatedMarkdown = restoreTaskLineInMarkdown(
    currentMarkdown,
    deletedTask.index,
    deletedTask.rawLine
  );
  await writeTextAtomic(storedPlanPath, updatedMarkdown);

  const parsed = parsePlanMarkdown(updatedMarkdown);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const entries = session.tasks.map((t) => ({
    done: t.done,
    at: t.at,
    pomodoros: t.pomodoros
  }));
  const insertAt = Math.max(0, Math.min(entries.length, Number(deletedTask.index) || 0));
  entries.splice(insertAt, 0, {
    done: Boolean(deletedTask.done),
    at: deletedTask.at || null,
    pomodoros: normalizePomodoros(deletedTask.pomodoros)
  });

  const normalizedEntries = entries.map((entry, idx) => ({
    index: idx,
    done: entry.done,
    at: entry.at,
    pomodoros: entry.pomodoros
  }));

  await writeTextAtomic(
    session.sidecarPath,
    JSON.stringify(buildSidecarPayload(storedPlanPath, normalizedEntries), null, 2)
  );

  const updatedSession = buildPlanSession(
    storedPlanPath,
    session.sidecarPath,
    parsed,
    normalizedEntries
  );
  return { ...updatedSession, alreadyCompletedOnLoad: false };
}

/**
 * Increments the completed Pomodoro counter on a linked task inside its .progress.json sidecar.
 */
async function incrementTaskPomodoro(storedPlanPath, flattenedIndex, now = new Date()) {
  const session = await loadPlanFromStoredPath(storedPlanPath, { now });
  if (!session.ok) {
    return session;
  }
  if (flattenedIndex < 0 || flattenedIndex >= session.tasks.length) {
    return { ok: false, error: 'Task index out of bounds.' };
  }

  const nextEntries = session.tasks.map((t, idx) => ({
    index: idx,
    done: t.done,
    at: t.at,
    pomodoros: idx === flattenedIndex ? t.pomodoros + 1 : t.pomodoros
  }));

  await writeTextAtomic(
    session.sidecarPath,
    JSON.stringify(buildSidecarPayload(storedPlanPath, nextEntries), null, 2)
  );

  const parsed = parsePlanMarkdown(
    await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'))
  );
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const updatedSession = buildPlanSession(storedPlanPath, session.sidecarPath, parsed, nextEntries);
  return { ...updatedSession, alreadyCompletedOnLoad: false };
}

/**
 * Appends a non-empty session note to the stored plan file.
 */
async function saveSessionNoteToPlan(storedPlanPath, noteText, now = new Date()) {
  const trimmed = typeof noteText === 'string' ? noteText.trim() : '';
  if (!trimmed) {
    return { ok: true, appended: false };
  }
  const currentMarkdown = await withLockRetry(() => fs.readFile(storedPlanPath, 'utf8'));
  const updatedMarkdown = appendSessionNoteToMarkdown(
    currentMarkdown,
    trimmed,
    formatLocalTimestamp(now)
  );
  await writeTextAtomic(storedPlanPath, updatedMarkdown);
  return { ok: true, appended: true };
}

/**
 * Deletes only the stored plan .md file and its matching .progress.json sidecar, strictly inside recordsDir.
 */
async function discardStoredPlan(storedPlanPath, recordsDir) {
  if (!storedPlanPath || !recordsDir) {
    throw new Error('Missing plan path or records directory.');
  }
  const resolvedPlan = path.resolve(storedPlanPath);
  const resolvedSidecar = path.resolve(getSidecarPath(resolvedPlan));

  if (!isPathInsideDir(resolvedPlan, recordsDir) || !isPathInsideDir(resolvedSidecar, recordsDir)) {
    throw new Error('Refusing to delete files outside the configured records directory.');
  }

  await withLockRetry(() => fs.rm(resolvedPlan, { force: true }));
  await withLockRetry(() => fs.rm(resolvedSidecar, { force: true }));
  return { ok: true, deletedPlanPath: resolvedPlan, deletedSidecarPath: resolvedSidecar };
}

module.exports = {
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
  resolveUniqueFilePath,
  restoreDeletedTaskInStoredPlan,
  saveSessionNoteToPlan,
  slugifyTitle,
  togglePlanTask
};
