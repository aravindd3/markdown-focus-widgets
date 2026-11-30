(function () {
  const {
    clampMinutes,
    createSession,
    formatElapsedMMSS,
    formatMMSS,
    getSessionProgress,
    normalizeLinkedTask,
    pauseSession,
    resumeSession,
    sanitizeTaskInput
  } = window.GatoTimerLogic;

  const STATES = {
    SETUP: 'setup',
    TIMER: 'timer',
    ALARM: 'alarm',
    LOG: 'log'
  };

  const widgetRoot = document.getElementById('widget-root');
  const svgStage = document.getElementById('svg-stage');
  const crtScreen = document.getElementById('crt-screen');

  const views = {
    [STATES.SETUP]: document.getElementById('view-setup'),
    [STATES.TIMER]: document.getElementById('view-timer'),
    [STATES.ALARM]: document.getElementById('view-alarm'),
    [STATES.LOG]: document.getElementById('view-log')
  };

  const miniTodayBadgeEl = document.getElementById('mini-today-badge');
  const miniMinutesEl = document.getElementById('mini-minutes');
  const miniSetupTaskEl = document.getElementById('mini-setup-task');
  const timerModeBadgeEl = document.getElementById('timer-mode-badge');
  const countdownTextEl = document.getElementById('countdown-text');
  const pausedBadgeEl = document.getElementById('paused-badge');
  const alarmTitleEl = document.getElementById('alarm-title');
  const logStatusEl = document.getElementById('log-status');
  const crtProgressEl = document.getElementById('crt-progress');
  const crtProgressFillEl = document.getElementById('crt-progress-fill');

  const scene = window.GatoSvg.renderGatoScene(svgStage);

  let currentState = STATES.SETUP;
  let currentTheme = 'ginger';
  let todayCount = 0;
  let draftMinutes = 25;
  let draftTask = '';
  let pendingLinkedTask = null;
  let activeSession = null;
  let finishedSummary = null;
  let timerInterval = null;
  let alarmFlashInterval = null;
  let alarmFlashPhase = false;
  let isDragging = false;
  let isLogging = false;
  let logErrorText = '';
  let preferredSetupTab = null;

  function applyTheme(theme) {
    const valid = theme === 'classic' || theme === 'midnight' ? theme : 'ginger';
    currentTheme = valid;
    document.documentElement.setAttribute('data-theme', valid);
  }

  function applyTodayCount(count) {
    todayCount = Math.max(0, Number(count) || 0);
    miniTodayBadgeEl.hidden = todayCount <= 0;
    miniTodayBadgeEl.textContent = `×${todayCount}`;
  }

  function buildFlyoutSnapshot(progress) {
    const activeProgress =
      progress || (activeSession ? getSessionProgress(activeSession, Date.now()) : null);
    const activeMode = activeSession?.mode || finishedSummary?.mode || 'focus';
    return {
      state: currentState,
      mode: activeMode,
      setupTab: preferredSetupTab,
      theme: currentTheme,
      todayCount,
      draftMinutes,
      draftTask,
      remainingText: activeProgress ? formatMMSS(activeProgress.remainingMs) : formatMMSS(draftMinutes * 60000),
      isPaused: Boolean(activeProgress?.isPaused),
      sessionTask: activeSession?.task || '',
      linkedTask: activeSession?.linkedTask || finishedSummary?.linkedTask || pendingLinkedTask || null,
      finishedSummary: finishedSummary
        ? {
            completed: finishedSummary.completed,
            plannedMinutes: finishedSummary.plannedMinutes,
            elapsedText: formatElapsedMMSS(finishedSummary.elapsedMs),
            task: finishedSummary.task
          }
        : null,
      isLogging,
      logError: logErrorText
    };
  }

  function broadcastFlyoutState(progress) {
    window.gatoApi.sendFlyoutState(buildFlyoutSnapshot(progress));
  }

  function setActiveView(nextState) {
    currentState = nextState;
    for (const [stateName, el] of Object.entries(views)) {
      el.classList.toggle('is-active', stateName === nextState);
    }
    const activeMode = activeSession?.mode || finishedSummary?.mode || 'focus';
    const isBreak = activeMode === 'break' && (nextState === STATES.TIMER || nextState === STATES.ALARM);
    crtProgressEl.hidden = nextState !== STATES.TIMER;
    crtScreen.classList.toggle('is-break', isBreak);
    crtScreen.classList.toggle('is-alarm', nextState === STATES.ALARM);
    timerModeBadgeEl.hidden = !(nextState === STATES.TIMER && isBreak);
    alarmTitleEl.textContent = isBreak ? 'BREAK UP' : 'TIME UP';
    scene.setMood(
      nextState,
      activeSession?.pausedAtMs !== null && nextState === STATES.TIMER,
      isBreak
    );
    broadcastFlyoutState();
  }

  function clearLoops() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (alarmFlashInterval) {
      clearInterval(alarmFlashInterval);
      alarmFlashInterval = null;
    }
    window.GatoAudio.stopAlarm();
    scene.setAlarmColor(null);
  }

  function syncMiniSetup() {
    miniMinutesEl.textContent = String(draftMinutes);
    miniSetupTaskEl.textContent = draftTask || '';
    miniSetupTaskEl.hidden = !draftTask;
  }

  function setProgressFraction(fraction) {
    const clamped = Math.max(0, Math.min(1, Number(fraction) || 0));
    crtProgressFillEl.style.width = `${Math.round(clamped * 100)}%`;
    scene.setWedgeFraction(clamped);
  }

  function returnToSetup({ clearTask = true } = {}) {
    clearLoops();
    activeSession = null;
    finishedSummary = null;
    if (clearTask) {
      draftTask = '';
      pendingLinkedTask = null;
    }
    logErrorText = '';
    setProgressFraction(0);
    syncMiniSetup();
    setActiveView(STATES.SETUP);
  }

  function renderTimerTick() {
    if (!activeSession || currentState !== STATES.TIMER) {
      return;
    }
    const progress = getSessionProgress(activeSession, Date.now());
    countdownTextEl.textContent = formatMMSS(progress.remainingMs);
    pausedBadgeEl.hidden = !progress.isPaused;
    scene.setMood(STATES.TIMER, progress.isPaused, activeSession.mode === 'break');
    setProgressFraction(progress.fraction);
    broadcastFlyoutState(progress);

    if (progress.isComplete) {
      triggerAlarm();
    }
  }

  function startSession(overrideMinutes, overrideTask, options = {}) {
    const mode = options?.mode === 'break' ? 'break' : 'focus';
    const mins = overrideMinutes !== undefined ? clampMinutes(overrideMinutes) : draftMinutes;
    const task =
      mode === 'break'
        ? 'Break'
        : overrideTask !== undefined
          ? sanitizeTaskInput(overrideTask)
          : draftTask;
    const linkedTask =
      mode === 'focus'
        ? normalizeLinkedTask(
            options?.linkedTask !== undefined ? options.linkedTask : pendingLinkedTask
          )
        : null;

    if (mode === 'focus') {
      draftMinutes = mins;
      draftTask = task;
      pendingLinkedTask = null;
      syncMiniSetup();
      window.gatoApi.setLastMinutes(draftMinutes).catch(() => {});
    }

    activeSession = createSession(mins, task, Date.now(), { mode, linkedTask });
    finishedSummary = null;
    clearLoops();
    window.gatoApi.closeFlyout();
    setActiveView(STATES.TIMER);
    renderTimerTick();

    timerInterval = setInterval(renderTimerTick, 150);
  }

  function togglePause() {
    if (!activeSession || currentState !== STATES.TIMER) {
      return;
    }
    const now = Date.now();
    activeSession =
      activeSession.pausedAtMs !== null
        ? resumeSession(activeSession, now)
        : pauseSession(activeSession, now);
    renderTimerTick();
  }

  function triggerAlarm() {
    clearLoops();
    const isBreak = activeSession?.mode === 'break';
    finishedSummary = {
      sessionId: activeSession.sessionId,
      mode: activeSession.mode,
      completed: true,
      plannedMinutes: activeSession.plannedMinutes,
      elapsedMs: activeSession.plannedMs,
      task: activeSession.task,
      linkedTask: activeSession.linkedTask
    };

    scene.setWedgeFraction(1);
    setActiveView(STATES.ALARM);
    alarmFlashPhase = false;
    const colorA = isBreak ? '#5eb580' : '#c38a42';
    const colorB = isBreak ? '#86efac' : '#D9A97A';
    scene.setAlarmColor(colorA);

    alarmFlashInterval = setInterval(() => {
      alarmFlashPhase = !alarmFlashPhase;
      crtScreen.classList.toggle('is-alarm', alarmFlashPhase);
      scene.setAlarmColor(alarmFlashPhase ? colorB : colorA);
    }, isBreak ? 340 : 220);

    if (isBreak) {
      window.GatoAudio.startAlarm(15000, { mode: 'break' });
      return;
    }

    window.GatoAudio.startAlarm(30000, { mode: 'focus' });
    window.gatoApi.shakeWindow().catch(() => {});
    window.gatoApi
      .recordCompletedFocus()
      .then((cfg) => {
        if (typeof cfg?.todayCount === 'number') {
          applyTodayCount(cfg.todayCount);
          broadcastFlyoutState();
        }
      })
      .catch(() => {});

    window.gatoApi.sendBridgeEvent('session-completed', {
      sessionId: finishedSummary.sessionId,
      plannedMinutes: finishedSummary.plannedMinutes,
      elapsedMs: finishedSummary.elapsedMs,
      task: finishedSummary.task,
      linkedTask: finishedSummary.linkedTask
    });
  }

  function abandonSession() {
    if (!activeSession || currentState !== STATES.TIMER) {
      return;
    }
    if (activeSession.mode === 'break') {
      returnToSetup({ clearTask: false });
      return;
    }
    const progress = getSessionProgress(activeSession, Date.now());
    clearLoops();
    finishedSummary = {
      sessionId: activeSession.sessionId,
      mode: 'focus',
      completed: false,
      plannedMinutes: activeSession.plannedMinutes,
      elapsedMs: progress.elapsedMs,
      task: activeSession.task,
      linkedTask: activeSession.linkedTask
    };
    enterLogPrompt();
  }

  function acknowledgeAlarm() {
    if (currentState !== STATES.ALARM) {
      return;
    }
    if (finishedSummary?.mode === 'break') {
      returnToSetup({ clearTask: false });
      return;
    }
    enterLogPrompt();
  }

  function enterLogPrompt() {
    clearLoops();
    if (!finishedSummary || finishedSummary.mode === 'break') {
      returnToSetup({ clearTask: false });
      return;
    }
    activeSession = null;
    logErrorText = '';
    logStatusEl.textContent = finishedSummary.completed ? 'DONE' : 'ENDED';
    logStatusEl.classList.toggle('is-abandoned', !finishedSummary.completed);
    setActiveView(STATES.LOG);
  }

  async function handleLogSubmit({ startBreakMinutes = 0 } = {}) {
    if (!finishedSummary || isLogging) {
      return;
    }
    isLogging = true;
    logErrorText = '';
    broadcastFlyoutState();

    try {
      const result = await window.gatoApi.appendSessionLog(finishedSummary);
      if (result && result.ok) {
        isLogging = false;
        window.gatoApi.sendBridgeEvent('session-logged', {
          sessionId: finishedSummary.sessionId,
          completed: finishedSummary.completed,
          task: finishedSummary.task,
          linkedTask: finishedSummary.linkedTask
        });
        if (startBreakMinutes > 0) {
          draftTask = '';
          pendingLinkedTask = null;
          syncMiniSetup();
          startSession(startBreakMinutes, 'Break', { mode: 'break' });
        } else {
          window.gatoApi.closeFlyout();
          returnToSetup();
        }
        return;
      }
      if (result && result.canceled) {
        logErrorText = 'Select a log location first';
      }
    } catch (err) {
      logErrorText = 'Log failed';
      console.error('Log error:', err);
    } finally {
      isLogging = false;
      broadcastFlyoutState();
    }
  }

  async function handleOpenBreakSetup() {
    if (currentState !== STATES.LOG) {
      return;
    }
    if (finishedSummary && !isLogging) {
      try {
        await window.gatoApi.appendSessionLog(finishedSummary);
        window.gatoApi.sendBridgeEvent('session-logged', {
          sessionId: finishedSummary.sessionId,
          completed: finishedSummary.completed,
          task: finishedSummary.task,
          linkedTask: finishedSummary.linkedTask
        });
      } catch {
        // Proceed to break setup even if log target isn't configured yet.
      }
    }
    returnToSetup();
  }

  // CRT Hover & Click -> Hybrid Flyout Trigger
  crtScreen.addEventListener('pointerenter', () => {
    if (!isDragging) {
      window.gatoApi.notifyCrtHover(true, currentState);
    }
  });

  crtScreen.addEventListener('pointerleave', () => {
    window.gatoApi.notifyCrtHover(false, currentState);
  });

  crtScreen.addEventListener('click', (event) => {
    event.stopPropagation();
    if (currentState === STATES.TIMER) {
      togglePause();
      return;
    }
    window.gatoApi.notifyCrtClick(currentState);
  });

  // Actions coming back from the AMOLED flyout panel
  window.gatoApi.onFlyoutAction((action) => {
    if (!action || typeof action !== 'object') {
      return;
    }
    switch (action.type) {
      case 'set-minutes':
        draftMinutes = clampMinutes(action.minutes);
        syncMiniSetup();
        window.gatoApi.setLastMinutes(draftMinutes).catch(() => {});
        broadcastFlyoutState();
        break;
      case 'set-task': {
        const nextTask = sanitizeTaskInput(action.task);
        if (
          pendingLinkedTask &&
          nextTask !== sanitizeTaskInput(pendingLinkedTask.fullText)
        ) {
          pendingLinkedTask = null;
        }
        draftTask = nextTask;
        syncMiniSetup();
        broadcastFlyoutState();
        break;
      }
      case 'start':
        startSession(action.minutes, action.task, { mode: 'focus' });
        break;
      case 'start-break':
        startSession(action.minutes || 5, 'Break', { mode: 'break' });
        break;
      case 'open-break-setup':
        handleOpenBreakSetup();
        break;
      case 'toggle-pause':
        togglePause();
        break;
      case 'abandon':
        abandonSession();
        break;
      case 'ack-alarm':
        acknowledgeAlarm();
        break;
      case 'log':
        handleLogSubmit();
        break;
      case 'log-and-break':
        handleLogSubmit({ startBreakMinutes: clampMinutes(action.minutes || 5) });
        break;
      case 'skip':
        if (currentState === STATES.LOG) {
          window.gatoApi.closeFlyout();
          returnToSetup();
        }
        break;
      default:
        break;
    }
  });

  // Incoming commands from Typewriter via local bridge
  window.gatoApi.onBridgeCommand(async (cmd) => {
    if (!cmd || typeof cmd !== 'object') {
      return;
    }
    if (cmd.type === 'focus-task') {
      const linkedTask = normalizeLinkedTask(cmd.linkedTask);
      const nextTask = sanitizeTaskInput(cmd.task || linkedTask?.fullText || '');
      clearLoops();
      activeSession = null;
      finishedSummary = null;
      logErrorText = '';
      setProgressFraction(0);
      draftTask = nextTask;
      pendingLinkedTask = linkedTask;
      syncMiniSetup();
      preferredSetupTab = 'focus';

      if (cmd.autoStart) {
        preferredSetupTab = null;
        startSession(draftMinutes, nextTask, { mode: 'focus', linkedTask });
      } else {
        setActiveView(STATES.SETUP);
        preferredSetupTab = null;
      }
      return;
    }

    if (cmd.type === 'end-early' && currentState === STATES.TIMER && activeSession) {
      if (cmd.action === 'discard' || activeSession.mode === 'break') {
        window.gatoApi.closeFlyout();
        returnToSetup();
        return;
      }

      const progress = getSessionProgress(activeSession, Date.now());
      clearLoops();
      finishedSummary = {
        sessionId: activeSession.sessionId,
        mode: 'focus',
        completed: true,
        plannedMinutes: activeSession.plannedMinutes,
        elapsedMs: progress.elapsedMs,
        task: activeSession.task,
        linkedTask: activeSession.linkedTask
      };
      activeSession = null;

      window.gatoApi
        .recordCompletedFocus()
        .then((cfg) => {
          if (typeof cfg?.todayCount === 'number') {
            applyTodayCount(cfg.todayCount);
            broadcastFlyoutState();
          }
        })
        .catch(() => {});

      const cfg = await window.gatoApi.getConfig().catch(() => null);
      if (cfg && cfg.logTarget) {
        await handleLogSubmit();
      } else {
        enterLogPrompt();
      }
    }
  });

  window.addEventListener('keydown', (event) => {
    if (currentState === STATES.SETUP && event.key === 'Enter') {
      event.preventDefault();
      startSession();
      return;
    }

    if (currentState === STATES.TIMER) {
      if (event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        abandonSession();
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePause();
      }
      return;
    }

    if (currentState === STATES.ALARM && event.key === 'Enter') {
      event.preventDefault();
      acknowledgeAlarm();
      return;
    }

    if (currentState === STATES.LOG) {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleLogSubmit();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        window.gatoApi.closeFlyout();
        returnToSetup();
      }
    }
  });

  // Custom window drag on non-CRT surfaces
  function isCrtOrInteractive(target) {
    return Boolean(target && target.closest('#crt-screen, input, button, a, textarea, select'));
  }

  let activeDragPointerId = null;

  widgetRoot.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || isCrtOrInteractive(event.target)) {
      return;
    }
    activeDragPointerId = event.pointerId;
    isDragging = true;
    widgetRoot.classList.add('is-dragging');
    try {
      widgetRoot.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable.
    }
    window.gatoApi.startDrag();
  });

  widgetRoot.addEventListener('pointermove', (event) => {
    if (isDragging && event.pointerId === activeDragPointerId) {
      window.gatoApi.dragMove();
    }
  });

  function stopPointerDrag(event) {
    if (!isDragging || (event && event.pointerId !== activeDragPointerId)) {
      return;
    }
    isDragging = false;
    activeDragPointerId = null;
    widgetRoot.classList.remove('is-dragging');
    window.gatoApi.endDrag();
  }

  widgetRoot.addEventListener('pointerup', stopPointerDrag);
  widgetRoot.addEventListener('pointercancel', stopPointerDrag);

  widgetRoot.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    window.gatoApi.showContextMenu();
  });

  window.gatoApi.onConfigUpdated((cfg) => {
    window.GatoAudio.setMuted(Boolean(cfg?.muted));
    applyTheme(cfg?.theme);
    if (typeof cfg?.todayCount === 'number') {
      applyTodayCount(cfg.todayCount);
    }
  });

  window.gatoApi
    .getConfig()
    .then((cfg) => {
      window.GatoAudio.setMuted(Boolean(cfg?.muted));
      applyTheme(cfg?.theme);
      applyTodayCount(cfg?.todayCount || 0);
      if (currentState === STATES.SETUP && !activeSession && cfg?.lastMinutes) {
        draftMinutes = clampMinutes(cfg.lastMinutes);
        syncMiniSetup();
        broadcastFlyoutState();
      }
    })
    .catch(() => {});

  returnToSetup();
})();
