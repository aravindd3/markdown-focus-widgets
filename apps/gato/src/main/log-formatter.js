const fs = require('node:fs/promises');
const path = require('node:path');

function pad2(value) {
  return String(value).padStart(2, '0');
}

/**
 * Formats a Date in local time as YYYY-MM-DD.
 */
function formatLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date in local time as YYYY-MM-DD HH:mm.
 */
function formatLocalTimestamp(date = new Date()) {
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `${formatLocalDate(date)} ${hours}:${minutes}`;
}

/**
 * Formats elapsed milliseconds as MM:SS.
 */
function formatDurationMMSS(elapsedMs) {
  const totalSeconds = Math.max(0, Math.floor(Number(elapsedMs || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

/**
 * Sanitizes an optional task label so it fits cleanly inside a single Markdown line.
 */
function sanitizeTaskLabel(task) {
  if (typeof task !== 'string') {
    return '';
  }
  return task
    .replace(/[\r\n]+/g, ' ')
    .replace(/"/g, "'")
    .trim()
    .slice(0, 80);
}

/**
 * Formats a single Obsidian-compatible Markdown checklist line for a Pomodoro session.
 */
function formatSessionLine({ completed, timestamp = new Date(), plannedMinutes, elapsedMs, task = '' }) {
  const checkbox = completed ? '[x]' : '[ ]';
  const status = completed ? 'completed' : 'abandoned';
  const planned = Math.max(1, Math.min(180, Math.round(Number(plannedMinutes) || 25)));
  const elapsed = formatDurationMMSS(elapsedMs);
  const cleanTask = sanitizeTaskLabel(task);
  const taskSegment = cleanTask ? ` — "${cleanTask}"` : '';

  return `- ${checkbox} ${formatLocalTimestamp(timestamp)} — ${planned} min planned, ${elapsed} elapsed${taskSegment} — ${status} #pomodoro`;
}

/**
 * Resolves the destination Markdown file path from a single-file or daily-folder log target.
 */
function resolveLogFilePath(logTarget, date = new Date()) {
  if (!logTarget || typeof logTarget.path !== 'string' || !logTarget.path.trim()) {
    throw new Error('No Obsidian log destination configured.');
  }
  const targetPath = logTarget.path.trim();
  if (logTarget.mode === 'daily-folder') {
    return path.join(targetPath, `${formatLocalDate(date)}.md`);
  }
  if (logTarget.mode === 'file') {
    return targetPath;
  }
  throw new Error(`Unsupported log target mode: ${logTarget.mode}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Appends one Markdown line to filePath, creating parent folders/file if missing and retrying transient file locks.
 */
async function appendLogLine(filePath, line, { retries = 3, delayMs = 120 } = {}) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      let prefix = '';
      try {
        const existing = await fs.readFile(filePath, 'utf8');
        if (existing.length > 0 && !existing.endsWith('\n')) {
          prefix = '\n';
        }
      } catch (readErr) {
        if (readErr.code !== 'ENOENT') {
          throw readErr;
        }
      }

      await fs.appendFile(filePath, `${prefix}${line}\n`, 'utf8');
      return filePath;
    } catch (err) {
      const transient = err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES';
      if (!transient || attempt === retries) {
        throw err;
      }
      await sleep(delayMs * (attempt + 1));
    }
  }
  return filePath;
}

module.exports = {
  appendLogLine,
  formatDurationMMSS,
  formatLocalDate,
  formatLocalTimestamp,
  formatSessionLine,
  resolveLogFilePath,
  sanitizeTaskLabel
};
