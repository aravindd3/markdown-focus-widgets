(function () {
  const {
    clampMinutes,
    createSession,
    formatElapsedMMSS,
    formatMMSS,
    getSessionProgress,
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

  const miniMinutesEl = document.getElementById('mini-minutes');
  const miniSetupTaskEl = document.getElementById('mini-setup-task');
  const countdownTextEl = document.getElementById('countdown-text');
  const pausedBadgeEl = document.getElementById('paused-badge');
  const logStatusEl = document.getElementById('log-status');
  const crtProgressEl = document.getElementById('crt-progress');
  const crtProgressFillEl = document.getElementById('crt-progress-fill');

  const scene = window.GatoSvg.renderGatoScene(svgStage);

  let currentState = STATES.SETUP;
  let draftMinutes = 25;
  let draftTask = '';
  let activeSession = null;
  let finishedSummary = null;
  let timerInterval = null;
  let alarmFlashInterval = null;
  let alarmFlashPhase = false;
  let isDragging = false;
  let isLogging = false;
  let logErrorText = '';

  function buildFlyoutSnapshot(progress) {
    const activeProgress =
      progress || (activeSession ? getSessionProgress(activeSession, Date.now()) : null);
    return {
      state: currentState,
      draftMinutes,
      draftTask,
      remainingText: activeProgress ? formatMMSS(activeProgress.remainingMs) : formatMMSS(draftMinutes * 60000),
      isPaused: Boolean(activeProgress?.isPaused),
      sessionTask: activeSession?.task || '',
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
    crtProgressEl.hidden = nextState !== STATES.TIMER;
    crtScreen.classList.toggle('is-alarm', nextState === STATES.ALARM);
    scene.setMood(nextState, activeSession?.pausedAtMs !== null && nextState === STATES.TIMER);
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

  function returnToSetup() {
    clearLoops();
    activeSession = null;
    finishedSummary = null;
    draftTask = '';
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
    scene.setMood(STATES.TIMER, progress.isPaused);
    setProgressFraction(progress.fraction);
    broadcastFlyoutState(progress);

    if (progress.isComplete) {
      triggerAlarm();
    }
  }

  function startSession(overrideMinutes, overrideTask) {
    if (overrideMinutes !== undefined) {
      draftMinutes = clampMinutes(overrideMinutes);
    }
    if (overrideTask !== undefined) {
      draftTask = sanitizeTaskInput(overrideTask);
    }
    syncMiniSetup();
    window.gatoApi.setLastMinutes(draftMinutes).catch(() => {});

    activeSession = createSession(draftMinutes, draftTask, Date.now());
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
    finishedSummary = {
      completed: true,
      plannedMinutes: activeSession.plannedMinutes,
      elapsedMs: activeSession.plannedMs,
      task: activeSession.task
    };

    scene.setWedgeFraction(1);
    setActiveView(STATES.ALARM);
    alarmFlashPhase = false;
    scene.setAlarmColor('#c38a42');

    alarmFlashInterval = setInterval(() => {
      alarmFlashPhase = !alarmFlashPhase;
      crtScreen.classList.toggle('is-alarm', alarmFlashPhase);
      scene.setAlarmColor(alarmFlashPhase ? '#D9A97A' : '#c38a42');
    }, 220);

    window.GatoAudio.startAlarm(30000);
    window.gatoApi.shakeWindow().catch(() => {});
  }

  function abandonSession() {
    if (!activeSession || currentState !== STATES.TIMER) {
      return;
    }
    const progress = getSessionProgress(activeSession, Date.now());
    clearLoops();
    finishedSummary = {
      completed: false,
      plannedMinutes: activeSession.plannedMinutes,
      elapsedMs: progress.elapsedMs,
      task: activeSession.task
    };
    enterLogPrompt();
  }

  function enterLogPrompt() {
    clearLoops();
    if (!finishedSummary) {
      returnToSetup();
      return;
    }
    logErrorText = '';
    logStatusEl.textContent = finishedSummary.completed ? 'DONE' : 'ENDED';
    logStatusEl.classList.toggle('is-abandoned', !finishedSummary.completed);
    setActiveView(STATES.LOG);
  }

  async function handleLogSubmit() {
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
        window.gatoApi.closeFlyout();
        returnToSetup();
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

  // Actions coming back from the spacious AMOLED flyout panel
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
      case 'set-task':
        draftTask = sanitizeTaskInput(action.task);
        syncMiniSetup();
        broadcastFlyoutState();
        break;
      case 'start':
        startSession(action.minutes, action.task);
        break;
      case 'toggle-pause':
        togglePause();
        break;
      case 'abandon':
        abandonSession();
        break;
      case 'ack-alarm':
        if (currentState === STATES.ALARM) {
          enterLogPrompt();
        }
        break;
      case 'log':
        handleLogSubmit();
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
      enterLogPrompt();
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

  // Custom window drag on non-CRT surfaces (keeps Windows contextmenu & CRT hover/click working)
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
  });

  window.gatoApi
    .getConfig()
    .then((cfg) => {
      window.GatoAudio.setMuted(Boolean(cfg?.muted));
      if (currentState === STATES.SETUP && !activeSession && cfg?.lastMinutes) {
        draftMinutes = clampMinutes(cfg.lastMinutes);
        syncMiniSetup();
        broadcastFlyoutState();
      }
    })
    .catch(() => {});

  returnToSetup();
})();
