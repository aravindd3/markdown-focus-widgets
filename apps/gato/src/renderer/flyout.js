(function () {
  const { clampMinutes, sanitizeTaskInput } = window.GatoTimerLogic;

  const flyoutRoot = document.getElementById('flyout-root');
  const muteBtn = document.getElementById('mute-btn');
  const closeBtn = document.getElementById('close-btn');

  const views = {
    setup: document.getElementById('flyout-setup'),
    timer: document.getElementById('flyout-timer'),
    alarm: document.getElementById('flyout-alarm'),
    log: document.getElementById('flyout-log')
  };

  const presetButtons = Array.from(document.querySelectorAll('.preset-btn'));
  const minutesInput = document.getElementById('minutes-input');
  const taskInput = document.getElementById('task-input');

  const timerTaskEl = document.getElementById('timer-task');
  const timerCountdownEl = document.getElementById('timer-countdown');
  const timerBadgeEl = document.getElementById('timer-badge');
  const pauseBtn = document.getElementById('pause-btn');
  const abandonBtn = document.getElementById('abandon-btn');

  const alarmAckBtn = document.getElementById('alarm-ack-btn');

  const logStatusEl = document.getElementById('log-status');
  const logMetaEl = document.getElementById('log-meta');
  const logTaskEl = document.getElementById('log-task');
  const logTargetEl = document.getElementById('log-target');
  const logBtn = document.getElementById('log-btn');
  const skipBtn = document.getElementById('skip-btn');
  const logErrorEl = document.getElementById('log-error');

  let currentState = 'setup';
  let isMuted = false;
  let inputLockReleaseTimer = null;

  function applyMuteState(muted) {
    isMuted = Boolean(muted);
    muteBtn.classList.toggle('is-muted', isMuted);
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    const label = isMuted ? 'Unmute alarm sound' : 'Mute alarm sound';
    muteBtn.title = label;
    muteBtn.setAttribute('aria-label', label);
  }

  function updatePresetHighlight(minutes) {
    const num = Number(minutes);
    for (const btn of presetButtons) {
      btn.classList.toggle('is-selected', Number(btn.dataset.min) === num);
    }
  }

  function formatTargetSummary(logTarget) {
    if (!logTarget || !logTarget.path) {
      return 'Log: Not Set (click LOG to pick)';
    }
    const parts = logTarget.path.split(/[\\/]/).filter(Boolean);
    const base = parts[parts.length - 1] || logTarget.path;
    const mode = logTarget.mode === 'daily-folder' ? 'Daily' : 'File';
    return `Log: ${base} (${mode})`;
  }

  function applySnapshot(snapshot) {
    if (!snapshot) {
      return;
    }
    currentState = snapshot.state || 'setup';
    for (const [name, el] of Object.entries(views)) {
      el.classList.toggle('is-active', name === currentState);
    }

    if (currentState === 'setup') {
      if (document.activeElement !== minutesInput) {
        minutesInput.value = String(snapshot.draftMinutes ?? 25);
      }
      if (document.activeElement !== taskInput) {
        taskInput.value = snapshot.draftTask || '';
      }
      updatePresetHighlight(snapshot.draftMinutes ?? 25);
    } else if (currentState === 'timer') {
      timerTaskEl.textContent = snapshot.sessionTask ? snapshot.sessionTask : 'Focus Session';
      timerCountdownEl.textContent = snapshot.remainingText || '25:00';
      timerBadgeEl.textContent = snapshot.isPaused ? 'PAUSED' : 'RUNNING';
      timerBadgeEl.classList.toggle('is-paused', Boolean(snapshot.isPaused));
      pauseBtn.textContent = snapshot.isPaused ? 'Resume' : 'Pause';
    } else if (currentState === 'log' && snapshot.finishedSummary) {
      const { completed, plannedMinutes, elapsedText, task } = snapshot.finishedSummary;
      logStatusEl.textContent = completed ? 'COMPLETED' : 'ABANDONED';
      logStatusEl.classList.toggle('is-abandoned', !completed);
      logMetaEl.textContent = `${plannedMinutes}m · ${elapsedText}`;
      logTaskEl.textContent = task || '(no label)';
      logBtn.disabled = Boolean(snapshot.isLogging);
      if (snapshot.logError) {
        logErrorEl.textContent = snapshot.logError;
        logErrorEl.hidden = false;
      } else {
        logErrorEl.textContent = '';
        logErrorEl.hidden = true;
      }
    }
  }

  // Hover & focus-lock coordination with main process
  flyoutRoot.addEventListener('pointerenter', () => {
    window.gatoApi.notifyFlyoutHover(true);
  });

  flyoutRoot.addEventListener('pointerleave', () => {
    window.gatoApi.notifyFlyoutHover(false);
  });

  function onInputFocus() {
    if (inputLockReleaseTimer) {
      clearTimeout(inputLockReleaseTimer);
      inputLockReleaseTimer = null;
    }
    window.gatoApi.setFlyoutInputLock(true);
  }

  function onInputBlur() {
    if (inputLockReleaseTimer) {
      clearTimeout(inputLockReleaseTimer);
    }
    // Brief delay prevents lock drop when tabbing between minutesInput and taskInput
    inputLockReleaseTimer = setTimeout(() => {
      inputLockReleaseTimer = null;
      const stillFocused =
        document.activeElement === minutesInput || document.activeElement === taskInput;
      window.gatoApi.setFlyoutInputLock(stillFocused);
    }, 60);
  }

  minutesInput.addEventListener('focus', () => {
    onInputFocus();
    minutesInput.select();
  });
  minutesInput.addEventListener('blur', () => {
    const clamped = clampMinutes(minutesInput.value);
    minutesInput.value = String(clamped);
    updatePresetHighlight(clamped);
    window.gatoApi.sendFlyoutAction({ type: 'set-minutes', minutes: clamped });
    onInputBlur();
  });
  minutesInput.addEventListener('input', () => {
    updatePresetHighlight(minutesInput.value);
  });

  taskInput.addEventListener('focus', onInputFocus);
  taskInput.addEventListener('blur', () => {
    const clean = sanitizeTaskInput(taskInput.value);
    taskInput.value = clean;
    window.gatoApi.sendFlyoutAction({ type: 'set-task', task: clean });
    onInputBlur();
  });
  taskInput.addEventListener('input', () => {
    window.gatoApi.sendFlyoutAction({
      type: 'set-task',
      task: sanitizeTaskInput(taskInput.value)
    });
  });

  for (const btn of presetButtons) {
    btn.addEventListener('click', () => {
      const mins = clampMinutes(btn.dataset.min);
      minutesInput.value = String(mins);
      updatePresetHighlight(mins);
      window.gatoApi.sendFlyoutAction({ type: 'set-minutes', minutes: mins });
    });
  }

  views.setup.addEventListener('submit', (event) => {
    event.preventDefault();
    const mins = clampMinutes(minutesInput.value);
    const task = sanitizeTaskInput(taskInput.value);
    window.gatoApi.sendFlyoutAction({ type: 'start', minutes: mins, task });
  });

  pauseBtn.addEventListener('click', () => {
    window.gatoApi.sendFlyoutAction({ type: 'toggle-pause' });
  });

  abandonBtn.addEventListener('click', () => {
    window.gatoApi.sendFlyoutAction({ type: 'abandon' });
  });

  alarmAckBtn.addEventListener('click', () => {
    window.gatoApi.sendFlyoutAction({ type: 'ack-alarm' });
  });

  logBtn.addEventListener('click', () => {
    window.gatoApi.sendFlyoutAction({ type: 'log' });
  });

  skipBtn.addEventListener('click', () => {
    window.gatoApi.sendFlyoutAction({ type: 'skip' });
  });

  logTargetEl.addEventListener('click', () => {
    window.gatoApi.chooseLogTarget().catch(() => {});
  });

  muteBtn.addEventListener('click', () => {
    window.gatoApi.setMuted(!isMuted).catch(() => {});
  });

  closeBtn.addEventListener('click', () => {
    window.gatoApi.closeFlyout();
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      window.gatoApi.closeFlyout();
      return;
    }
    if (currentState === 'timer') {
      if (event.code === 'Space') {
        event.preventDefault();
        window.gatoApi.sendFlyoutAction({ type: 'toggle-pause' });
      } else if (event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        window.gatoApi.sendFlyoutAction({ type: 'abandon' });
      }
      return;
    }
    if (currentState === 'alarm' && event.key === 'Enter') {
      event.preventDefault();
      window.gatoApi.sendFlyoutAction({ type: 'ack-alarm' });
      return;
    }
    if (currentState === 'log' && event.key === 'Enter') {
      event.preventDefault();
      window.gatoApi.sendFlyoutAction({ type: 'log' });
    }
  });

  window.gatoApi.onFlyoutState(applySnapshot);

  window.gatoApi.onConfigUpdated((cfg) => {
    logTargetEl.textContent = formatTargetSummary(cfg?.logTarget);
    applyMuteState(cfg?.muted);
  });

  window.gatoApi
    .getConfig()
    .then((cfg) => {
      logTargetEl.textContent = formatTargetSummary(cfg?.logTarget);
      applyMuteState(cfg?.muted);
    })
    .catch(() => {});
})();
