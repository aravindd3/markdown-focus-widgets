(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.GatoTimerLogic = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MIN_MINUTES = 1;
  const MAX_MINUTES = 180;
  const DEFAULT_MINUTES = 25;
  const MAX_TASK_LENGTH = 80;

  function clampMinutes(rawValue) {
    const num = Number.parseInt(String(rawValue ?? '').trim(), 10);
    if (!Number.isFinite(num)) {
      return DEFAULT_MINUTES;
    }
    return Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, num));
  }

  function sanitizeTaskInput(rawTask) {
    return String(rawTask ?? '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, MAX_TASK_LENGTH);
  }

  function normalizeLinkedTask(linkedTask) {
    if (!linkedTask || typeof linkedTask !== 'object') {
      return null;
    }
    const planPath = typeof linkedTask.planPath === 'string' ? linkedTask.planPath.trim() : '';
    const taskIndex = Number.isInteger(linkedTask.taskIndex) ? linkedTask.taskIndex : -1;
    const fullText = typeof linkedTask.fullText === 'string' ? linkedTask.fullText.trim() : '';
    if (!planPath || taskIndex < 0) {
      return null;
    }
    return { planPath, taskIndex, fullText };
  }

  function formatMMSS(totalMs) {
    const safeSeconds = Math.max(0, Math.ceil(Number(totalMs || 0) / 1000));
    const mins = Math.floor(safeSeconds / 60);
    const secs = safeSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatElapsedMMSS(elapsedMs) {
    const safeSeconds = Math.max(0, Math.floor(Number(elapsedMs || 0) / 1000));
    const mins = Math.floor(safeSeconds / 60);
    const secs = safeSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function createSession(minutes, task, nowMs = Date.now(), options = {}) {
    const plannedMinutes = clampMinutes(minutes);
    const plannedMs = plannedMinutes * 60 * 1000;
    const mode = options?.mode === 'break' ? 'break' : 'focus';
    const linkedTask = mode === 'focus' ? normalizeLinkedTask(options?.linkedTask) : null;
    const sessionId =
      typeof options?.sessionId === 'string' && options.sessionId
        ? options.sessionId
        : `${nowMs}-${Math.random().toString(36).slice(2, 8)}`;

    return {
      sessionId,
      mode,
      plannedMinutes,
      plannedMs,
      task: mode === 'break' ? 'Break' : sanitizeTaskInput(task),
      linkedTask,
      startedAtMs: nowMs,
      accumulatedPausedMs: 0,
      pausedAtMs: null
    };
  }

  function pauseSession(session, nowMs = Date.now()) {
    if (!session || session.pausedAtMs !== null) {
      return session;
    }
    return {
      ...session,
      pausedAtMs: nowMs
    };
  }

  function resumeSession(session, nowMs = Date.now()) {
    if (!session || session.pausedAtMs === null) {
      return session;
    }
    const extraPause = Math.max(0, nowMs - session.pausedAtMs);
    return {
      ...session,
      accumulatedPausedMs: session.accumulatedPausedMs + extraPause,
      pausedAtMs: null
    };
  }

  function getSessionProgress(session, nowMs = Date.now()) {
    if (!session) {
      return {
        elapsedMs: 0,
        remainingMs: 0,
        fraction: 0,
        isPaused: false,
        isComplete: false
      };
    }

    const effectiveNow = session.pausedAtMs !== null ? session.pausedAtMs : nowMs;
    const rawElapsed = Math.max(0, effectiveNow - session.startedAtMs - session.accumulatedPausedMs);
    const elapsedMs = Math.min(session.plannedMs, rawElapsed);
    const remainingMs = Math.max(0, session.plannedMs - elapsedMs);
    const fraction = session.plannedMs > 0 ? Math.min(1, elapsedMs / session.plannedMs) : 1;

    return {
      elapsedMs,
      remainingMs,
      fraction,
      isPaused: session.pausedAtMs !== null,
      isComplete: remainingMs <= 0
    };
  }

  return {
    DEFAULT_MINUTES,
    MAX_MINUTES,
    MAX_TASK_LENGTH,
    MIN_MINUTES,
    clampMinutes,
    createSession,
    formatElapsedMMSS,
    formatMMSS,
    getSessionProgress,
    normalizeLinkedTask,
    pauseSession,
    resumeSession,
    sanitizeTaskInput
  };
});
