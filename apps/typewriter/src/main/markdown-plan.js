const H1_RE = /^#\s+(.+?)\s*$/;
const H2_RE = /^##\s+(.+?)\s*$/;
const TASK_RE = /^(\s*-\s+\[)([ xX])(\]\s+)(.+?)\s*$/;
const FENCE_RE = /^\s*(```|~~~)/;
const DONE_STAMP_RE = /\s*\(done\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\)\s*$/;
const INVALID_PLAN_MESSAGE = "couldn't read this plan :(";

function pad2(value) {
  return String(value).padStart(2, '0');
}

/**
 * Formats a Date in local time as YYYY-MM-DD HH:mm.
 */
function formatLocalTimestamp(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `${year}-${month}-${day} ${hours}:${minutes}`;
}

/**
 * Formats a Date in local time as YYYYMMDD-HHmmss for collision-safe filenames.
 */
function formatFileTimestamp(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());
  return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

function detectEol(text) {
  return String(text ?? '').includes('\r\n') ? '\r\n' : '\n';
}

function stripTrailingDoneStamp(rawText) {
  let text = String(rawText ?? '').trim();
  let doneTimestamp = null;

  while (DONE_STAMP_RE.test(text)) {
    const match = text.match(DONE_STAMP_RE);
    if (!doneTimestamp && match) {
      doneTimestamp = match[1];
    }
    text = text.replace(DONE_STAMP_RE, '').trim();
  }

  return { text, doneTimestamp };
}

/**
 * Scans Markdown lines while skipping YAML frontmatter and fenced code blocks.
 */
function scanPlanLines(markdownText) {
  const raw = String(markdownText ?? '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);

  let startLine = 0;
  if (lines.length > 2 && lines[0].trim() === '---') {
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---' || lines[i].trim() === '...') {
        startLine = i + 1;
        break;
      }
    }
  }

  let title = '';
  let inFence = false;
  let currentSectionIndex = null;
  let currentSectionTitle = null;
  const sections = [];
  const tasks = [];

  for (let lineIndex = startLine; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];

    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      continue;
    }

    if (!title) {
      const h1Match = line.match(H1_RE);
      if (h1Match) {
        title = h1Match[1].trim();
        continue;
      }
    }

    const h2Match = line.match(H2_RE);
    if (h2Match) {
      currentSectionIndex = sections.length;
      currentSectionTitle = h2Match[1].trim();
      sections.push({
        index: currentSectionIndex,
        title: currentSectionTitle
      });
      continue;
    }

    const taskMatch = line.match(TASK_RE);
    if (taskMatch) {
      const marker = taskMatch[2];
      const { text: cleanedText, doneTimestamp } = stripTrailingDoneStamp(taskMatch[4]);
      if (!cleanedText) {
        continue;
      }
      tasks.push({
        index: tasks.length,
        lineIndex,
        text: cleanedText,
        done: marker === 'x' || marker === 'X',
        doneTimestamp,
        sectionIndex: currentSectionIndex,
        sectionTitle: currentSectionTitle
      });
    }
  }

  return { lines, title, sections, tasks };
}

/**
 * Normalizes casual shorthand typed into the idle box (e.g. #Title, -[Task], - Task) into valid Markdown.
 */
function normalizeTypedPlanInput(rawText) {
  const lines = String(rawText ?? '').split(/\r?\n/);
  let seenTitle = false;
  const normalized = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      normalized.push('');
      continue;
    }

    // Already valid ## section or - [ ] / - [x] task
    if (/^##\s+/.test(trimmed) || /^-\s+\[[ xX]\]\s+/.test(trimmed)) {
      normalized.push(trimmed);
      continue;
    }

    // #Title (missing space) or second #Heading -> ## Section
    const hashMatch = trimmed.match(/^#\s*(.+)$/);
    if (hashMatch && !trimmed.startsWith('##')) {
      if (!seenTitle) {
        seenTitle = true;
        normalized.push(`# ${hashMatch[1].trim()}`);
      } else {
        normalized.push(`## ${hashMatch[1].trim()}`);
      }
      continue;
    }

    // -[Task] shorthand -> - [ ] Task
    const bracketShorthand = trimmed.match(/^-\s*\[([^\]]+)\]\s*$/);
    if (bracketShorthand && !/^[ xX]$/.test(bracketShorthand[1])) {
      normalized.push(`- [ ] ${bracketShorthand[1].trim()}`);
      continue;
    }

    // - Task or * Task -> - [ ] Task
    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      normalized.push(`- [ ] ${bulletMatch[1].trim()}`);
      continue;
    }

    // 1. Task or 1) Task -> - [ ] Task
    const numberedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (numberedMatch) {
      normalized.push(`- [ ] ${numberedMatch[1].trim()}`);
      continue;
    }

    // Plain line: first line becomes # Title if none yet, otherwise - [ ] Task
    if (!seenTitle) {
      seenTitle = true;
      normalized.push(`# ${trimmed}`);
    } else {
      normalized.push(`- [ ] ${trimmed}`);
    }
  }

  return normalized.join('\n');
}

/**
 * Parses a Markdown checklist plan, requiring a # Title and at least one task line.
 */
function parsePlanMarkdown(markdownText) {
  const { title, sections, tasks } = scanPlanLines(markdownText);
  if (!title || tasks.length === 0) {
    return { ok: false, error: INVALID_PLAN_MESSAGE };
  }
  return {
    ok: true,
    title,
    sections,
    tasks
  };
}

/**
 * Updates a single task checkbox and optional (done YYYY-MM-DD HH:MM) stamp by flattened zero-based index.
 */
function updateMarkdownTaskLine(markdownText, flattenedIndex, checked, timestampStr = formatLocalTimestamp()) {
  const eol = detectEol(markdownText);
  const { lines, tasks } = scanPlanLines(markdownText);
  const targetTask = tasks[flattenedIndex];
  if (!targetTask) {
    return String(markdownText ?? '');
  }

  const line = lines[targetTask.lineIndex];
  const match = line.match(TASK_RE);
  if (!match) {
    return String(markdownText ?? '');
  }

  const prefix = match[1];
  const between = match[3];
  const { text: baseBody } = stripTrailingDoneStamp(match[4]);
  const nextMark = checked ? 'x' : ' ';
  const suffix = checked ? ` (done ${timestampStr})` : '';

  lines[targetTask.lineIndex] = `${prefix}${nextMark}${between}${baseBody}${suffix}`;
  return lines.join(eol);
}

/**
 * Inserts a new unchecked task line into a Markdown plan (optionally into a specific section or top/end).
 */
function appendTaskToMarkdown(markdownText, taskText, { sectionIndex = null, position = 'end' } = {}) {
  const cleaned = String(taskText ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!cleaned) {
    return String(markdownText ?? '');
  }
  const raw = String(markdownText ?? '');
  const eol = detectEol(raw);
  const newLine = `- [ ] ${cleaned}`;
  const { lines, sections, tasks } = scanPlanLines(raw);

  if (sectionIndex !== null && sectionIndex !== undefined && sections[sectionIndex]) {
    const sectionTasks = tasks.filter((t) => t.sectionIndex === sectionIndex);
    if (sectionTasks.length > 0) {
      const insertAt =
        position === 'top'
          ? sectionTasks[0].lineIndex
          : sectionTasks[sectionTasks.length - 1].lineIndex + 1;
      lines.splice(insertAt, 0, newLine);
      return lines.join(eol);
    }

    // Section has no tasks yet: find its ## heading line
    let seenSection = -1;
    let inFence = false;
    for (let i = 0; i < lines.length; i += 1) {
      if (FENCE_RE.test(lines[i])) {
        inFence = !inFence;
        continue;
      }
      if (!inFence && H2_RE.test(lines[i])) {
        seenSection += 1;
        if (seenSection === sectionIndex) {
          lines.splice(i + 1, 0, newLine);
          return lines.join(eol);
        }
      }
    }
  }

  if (position === 'top' && tasks.length > 0) {
    lines.splice(tasks[0].lineIndex, 0, newLine);
    return lines.join(eol);
  }

  const prefix = raw.length === 0 || raw.endsWith('\n') ? '' : eol;
  return `${raw}${prefix}${newLine}${eol}`;
}

/**
 * Reorders a task line from fromIndex to toIndex while preserving its exact text, checkbox, and timestamp.
 */
function moveTaskInMarkdown(markdownText, fromIndex, toIndex) {
  const raw = String(markdownText ?? '');
  const eol = detectEol(raw);
  const { lines, tasks } = scanPlanLines(raw);

  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tasks.length ||
    toIndex >= tasks.length
  ) {
    return raw;
  }

  const fromTask = tasks[fromIndex];
  const toTask = tasks[toIndex];
  const [movedLine] = lines.splice(fromTask.lineIndex, 1);

  const adjustedTargetLine =
    fromTask.lineIndex < toTask.lineIndex ? toTask.lineIndex - 1 : toTask.lineIndex;
  const insertLine = fromIndex < toIndex ? adjustedTargetLine + 1 : adjustedTargetLine;

  lines.splice(insertLine, 0, movedLine);
  return lines.join(eol);
}

/**
 * Updates a task's text while preserving indentation, checkbox state, and any (done ...) stamp.
 */
function editTaskInMarkdown(markdownText, flattenedIndex, newText) {
  const cleaned = stripTrailingDoneStamp(String(newText ?? '').replace(/[\r\n]+/g, ' ').trim()).text;
  const raw = String(markdownText ?? '');
  if (!cleaned) {
    return raw;
  }

  const eol = detectEol(raw);
  const { lines, tasks } = scanPlanLines(raw);
  const targetTask = tasks[flattenedIndex];
  if (!targetTask) {
    return raw;
  }

  const line = lines[targetTask.lineIndex];
  const match = line.match(TASK_RE);
  if (!match) {
    return raw;
  }

  const prefix = match[1];
  const marker = match[2];
  const between = match[3];
  const { doneTimestamp } = stripTrailingDoneStamp(match[4]);
  const suffix = doneTimestamp ? ` (done ${doneTimestamp})` : '';

  lines[targetTask.lineIndex] = `${prefix}${marker}${between}${cleaned}${suffix}`;
  return lines.join(eol);
}

/**
 * Removes a task line from a Markdown plan, refusing when only one task remains.
 */
function deleteTaskFromMarkdown(markdownText, flattenedIndex) {
  const raw = String(markdownText ?? '');
  const eol = detectEol(raw);
  const { lines, tasks } = scanPlanLines(raw);

  if (flattenedIndex < 0 || flattenedIndex >= tasks.length) {
    return { ok: false, markdown: raw, error: 'Task index out of bounds.' };
  }
  if (tasks.length <= 1) {
    return { ok: false, markdown: raw, error: 'A plan must keep at least one task.' };
  }

  const targetTask = tasks[flattenedIndex];
  const [removedLine] = lines.splice(targetTask.lineIndex, 1);
  return { ok: true, markdown: lines.join(eol), removedLine };
}

/**
 * Re-inserts a previously removed task line at targetIndex (used for Undo).
 */
function restoreTaskLineInMarkdown(markdownText, targetIndex, lineText) {
  const raw = String(markdownText ?? '');
  const cleanLine = String(lineText ?? '').replace(/[\r\n]+/g, '');
  if (!cleanLine.trim()) {
    return raw;
  }

  const eol = detectEol(raw);
  const { lines, tasks } = scanPlanLines(raw);
  if (tasks.length === 0) {
    const prefix = raw.length === 0 || raw.endsWith('\n') ? '' : eol;
    return `${raw}${prefix}${cleanLine}${eol}`;
  }

  const clamped = Math.max(0, Math.min(tasks.length, Number(targetIndex) || 0));
  const insertLine =
    clamped < tasks.length ? tasks[clamped].lineIndex : tasks[tasks.length - 1].lineIndex + 1;
  lines.splice(insertLine, 0, cleanLine);
  return lines.join(eol);
}

/**
 * Appends a session note block at the end of a stored Markdown plan when non-empty.
 */
function appendSessionNoteToMarkdown(markdownText, noteText, timestampStr = formatLocalTimestamp()) {
  const trimmedNote = typeof noteText === 'string' ? noteText.trim() : '';
  if (!trimmedNote) {
    return String(markdownText ?? '');
  }

  const raw = String(markdownText ?? '');
  const eol = detectEol(raw);
  const normalizedNote = trimmedNote.replace(/\r?\n/g, eol);
  const leading = raw.length === 0 ? '' : raw.endsWith('\n') ? eol : `${eol}${eol}`;
  return `${raw}${leading}---${eol}**session note (${timestampStr}):** ${normalizedNote}${eol}`;
}

module.exports = {
  INVALID_PLAN_MESSAGE,
  appendSessionNoteToMarkdown,
  appendTaskToMarkdown,
  deleteTaskFromMarkdown,
  editTaskInMarkdown,
  formatFileTimestamp,
  formatLocalTimestamp,
  moveTaskInMarkdown,
  normalizeTypedPlanInput,
  parsePlanMarkdown,
  restoreTaskLineInMarkdown,
  stripTrailingDoneStamp,
  updateMarkdownTaskLine
};
