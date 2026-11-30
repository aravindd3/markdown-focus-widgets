(function () {
  const { clampMinutes, sanitizeTaskInput } = window.GatoTimerLogic;

  const flyoutRoot = document.getElementById('flyout-root');
  const brandLoreBtn = document.getElementById('brand-lore-btn');
  const lorePopover = document.getElementById('lore-popover');
  const todayPill = document.getElementById('today-pill');
  const muteBtn = document.getElementById('mute-btn');
  const closeBtn = document.getElementById('close-btn');

  const views = {
    setup: document.getElementById('flyout-setup'),
    timer: document.getElementById('flyout-timer'),
    alarm: document.getElementById('flyout-alarm'),
    log: document.getElementById('flyout-log'),
    shortcut: document.getElementById('flyout-shortcut')
  };

  const modeSwitch = document.getElementById('mode-switch');
  const tabFocusBtn = document.getElementById('tab-focus');
  const tabBreakBtn = document.getElementById('tab-break');
  const focusSetupForm = document.getElementById('focus-setup-form');
  const breakSetupForm = document.getElementById('break-setup-form');

  const presetButtons = Array.from(document.querySelectorAll('.preset-btn'));
  const breakPresetButtons = Array.from(document.querySelectorAll('.break-preset-btn'));
  const minutesInput = document.getElementById('minutes-input');
  const breakMinutesInput = document.getElementById('break-minutes-input');
  const focusScrubber = document.getElementById('focus-scrubber');
  const breakScrubber = document.getElementById('break-scrubber');
  const taskInput = document.getElementById('task-input');

  const timerTaskEl = document.getElementById('timer-task');
  const timerCountdownEl = document.getElementById('timer-countdown');
  const timerBadgeEl = document.getElementById('timer-badge');
  const pauseBtn = document.getElementById('pause-btn');
  const abandonBtn = document.getElementById('abandon-btn');

  const alarmTitleEl = document.getElementById('alarm-title');
  const alarmAckBtn = document.getElementById('alarm-ack-btn');

  const logStatusEl = document.getElementById('log-status');
  const logMetaEl = document.getElementById('log-meta');
  const logTaskEl = document.getElementById('log-task');
  const logTargetEl = document.getElementById('log-target');
  const logBtn = document.getElementById('log-btn');
  const skipBtn = document.getElementById('skip-btn');
  const logNeedBreakBtn = document.getElementById('log-need-break-btn');
  const logErrorEl = document.getElementById('log-error');

  const shortcutCaptureInput = document.getElementById('shortcut-capture-input');
  const shortcutErrorEl = document.getElementById('shortcut-error');
  const shortcutSaveBtn = document.getElementById('shortcut-save-btn');
  const shortcutCancelBtn = document.getElementById('shortcut-cancel-btn');

  let currentState = 'setup';
  let currentMode = 'focus';
  let setupTab = 'focus';
  let isMuted = false;
  let currentShortcut = 'Ctrl+Alt+G';
  let draftShortcut = 'Ctrl+Alt+G';
  let shortcutModalOpen = false;
  let inputLockReleaseTimer = null;

  function applyTheme(theme) {
    const valid = theme === 'classic' || theme === 'midnight' ? theme : 'ginger';
    document.documentElement.setAttribute('data-theme', valid);
  }

  function applyMuteState(muted) {
    isMuted = Boolean(muted);
    window.GatoAudio.setMuted(isMuted);
    muteBtn.classList.toggle('is-muted', isMuted);
    muteBtn.setAttribute('aria-pressed', String(isMuted));
    const label = isMuted ? 'Unmute alarm sound' : 'Mute alarm sound';
    muteBtn.title = label;
    muteBtn.setAttribute('aria-label', label);
  }

  function applyTodayCount(count) {
    const num = Number(count) || 0;
    todayPill.hidden = num <= 0;
    todayPill.textContent = `🍅×${num}`;
  }

  function pulseClickFeedback(el, tickFreq = 1150) {
    if (!el) return;
    el.classList.remove('is-clicked');
    void el.offsetWidth;
    el.classList.add('is-clicked');
    setTimeout(() => el.classList.remove('is-clicked'), 130);
    window.GatoAudio.playUiTick(tickFreq);
  }

  function pulseNumberTick(inputEl) {
    if (!inputEl) return;
    inputEl.classList.remove('is-ticked');
    void inputEl.offsetWidth;
    inputEl.classList.add('is-ticked');
  }

  function updateScrubberVisual(wrapEl, minutes) {
    if (!wrapEl) return;
    const ticks = wrapEl.querySelector('.scrubber-ticks');
    if (ticks) {
      ticks.style.backgroundPositionX = `${-(Number(minutes) || 0) * 6}px`;
    }
  }

  function updatePresetHighlight(minutes) {
    const num = Number(minutes);
    for (const btn of presetButtons) {
      btn.classList.toggle('is-selected', Number(btn.dataset.min) === num);
    }
    updateScrubberVisual(focusScrubber, num);
  }

  function updateBreakPresetHighlight(minutes) {
    const num = Number(minutes);
    for (const btn of breakPresetButtons) {
      btn.classList.toggle('is-selected', Number(btn.dataset.breakMin) === num);
    }
    updateScrubberVisual(breakScrubber, num);
  }

  function setSetupTab(tabName) {
    setupTab = tabName === 'break' ? 'break' : 'focus';
    const isBreakTab = setupTab === 'break';

    modeSwitch.classList.toggle('is-break', isBreakTab);
    tabFocusBtn.classList.toggle('is-active', !isBreakTab);
    tabFocusBtn.setAttribute('aria-selected', String(!isBreakTab));
    tabBreakBtn.classList.toggle('is-active', isBreakTab);
    tabBreakBtn.setAttribute('aria-selected', String(isBreakTab));

    focusSetupForm.classList.toggle('is-active', !isBreakTab);
    breakSetupForm.classList.toggle('is-active', isBreakTab);

    const showBreakBorder =
      (currentState === 'setup' && isBreakTab) ||
      (currentMode === 'break' && (currentState === 'timer' || currentState === 'alarm'));
    flyoutRoot.classList.toggle('is-break-theme', showBreakBorder);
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

  function showActiveView(viewName) {
    for (const [name, el] of Object.entries(views)) {
      el.classList.toggle('is-active', name === viewName);
    }
  }

  function applySnapshot(snapshot) {
    if (!snapshot) {
      return;
    }
    currentState = snapshot.state || 'setup';
    currentMode = snapshot.mode === 'break' ? 'break' : 'focus';

    if (snapshot.setupTab === 'break' || snapshot.setupTab === 'focus') {
      setupTab = snapshot.setupTab;
    }

    if (typeof snapshot.todayCount === 'number') {
      applyTodayCount(snapshot.todayCount);
    }

    if (shortcutModalOpen) {
      showActiveView('shortcut');
      return;
    }

    showActiveView(currentState);
    setSetupTab(setupTab);

    if (currentState === 'setup') {
      if (document.activeElement !== minutesInput) {
        minutesInput.value = String(snapshot.draftMinutes ?? 25);
      }
      if (document.activeElement !== taskInput) {
        taskInput.value = snapshot.draftTask || '';
      }
      updatePresetHighlight(snapshot.draftMinutes ?? 25);
      updateBreakPresetHighlight(breakMinutesInput.value || 5);
    } else if (currentState === 'timer') {
      const isBreakMode = currentMode === 'break';
      timerTaskEl.textContent = isBreakMode
        ? 'Chill Break'
        : snapshot.sessionTask
          ? snapshot.sessionTask
          : 'Focus Session';
      timerCountdownEl.textContent = snapshot.remainingText || '25:00';
      timerBadgeEl.textContent = isBreakMode
        ? snapshot.isPaused
          ? 'BREAK PAUSED'
          : 'BREAK'
        : snapshot.isPaused
          ? 'PAUSED'
          : 'RUNNING';
      timerBadgeEl.classList.toggle('is-paused', Boolean(snapshot.isPaused));
      timerBadgeEl.classList.toggle('is-break', isBreakMode);
      pauseBtn.textContent = snapshot.isPaused ? 'Resume' : 'Pause';
      abandonBtn.textContent = isBreakMode ? 'End Break' : 'End & Log';
    } else if (currentState === 'alarm') {
      const isBreakMode = currentMode === 'break';
      alarmTitleEl.textContent = isBreakMode ? 'BREAK UP' : 'TIME UP';
      alarmAckBtn.textContent = isBreakMode ? 'Back to Focus' : 'Continue to Log';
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

  // Hover lock coordination with main process
  flyoutRoot.addEventListener('pointerenter', () => {
    window.gatoApi.notifyFlyoutHover(true);
  });

  flyoutRoot.addEventListener('pointerleave', () => {
    window.gatoApi.notifyFlyoutHover(false);
  });

  // Precision Scrubber Dial + Nudge Buttons + Wheel
  function attachScrubber(wrapEl, inputEl, { onChange }) {
    if (!wrapEl || !inputEl) return;
    const trackEl = wrapEl.querySelector('.scrubber-track');
    const nudgeBtns = Array.from(wrapEl.querySelectorAll('.scrubber-nudge'));

    function applyValue(nextVal, { playTick = true } = {}) {
      const clamped = clampMinutes(nextVal);
      const prev = clampMinutes(inputEl.value);
      inputEl.value = String(clamped);
      if (clamped !== prev) {
        pulseNumberTick(inputEl);
        if (playTick) {
          window.GatoAudio.playUiTick(clamped > prev ? 1320 : 980);
        }
      }
      onChange(clamped);
    }

    let holdTimer = null;
    let holdInterval = null;

    function stopHold() {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (holdInterval) {
        clearInterval(holdInterval);
        holdInterval = null;
      }
    }

    for (const btn of nudgeBtns) {
      const step = Number(btn.dataset.step) || 0;
      btn.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        applyValue(clampMinutes(inputEl.value) + step);
        stopHold();
        holdTimer = setTimeout(() => {
          holdInterval = setInterval(() => {
            applyValue(clampMinutes(inputEl.value) + step);
          }, 70);
        }, 320);
      });
      btn.addEventListener('pointerup', stopHold);
      btn.addEventListener('pointerleave', stopHold);
      btn.addEventListener('pointercancel', stopHold);
    }

    if (trackEl) {
      let dragStartX = 0;
      let dragStartVal = 25;
      let scrubbing = false;

      trackEl.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        scrubbing = true;
        dragStartX = event.clientX;
        dragStartVal = clampMinutes(inputEl.value);
        wrapEl.classList.add('is-scrubbing');
        window.gatoApi.setFlyoutInputLock(true);
        try {
          trackEl.setPointerCapture(event.pointerId);
        } catch {
          // Ignore if unavailable.
        }
      });

      trackEl.addEventListener('pointermove', (event) => {
        if (!scrubbing) return;
        const deltaSteps = Math.round((dragStartX - event.clientX) / 5);
        applyValue(dragStartVal + deltaSteps);
      });

      function endScrub() {
        if (!scrubbing) return;
        scrubbing = false;
        wrapEl.classList.remove('is-scrubbing');
        window.gatoApi.setFlyoutInputLock(false);
      }

      trackEl.addEventListener('pointerup', endScrub);
      trackEl.addEventListener('pointercancel', endScrub);

      trackEl.addEventListener(
        'wheel',
        (event) => {
          event.preventDefault();
          const dir = event.deltaY < 0 ? 1 : -1;
          applyValue(clampMinutes(inputEl.value) + dir);
        },
        { passive: false }
      );
    }

    inputEl.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const dir = event.deltaY < 0 ? 1 : -1;
        applyValue(clampMinutes(inputEl.value) + dir);
      },
      { passive: false }
    );
  }

  attachScrubber(focusScrubber, minutesInput, {
    onChange(mins) {
      updatePresetHighlight(mins);
      window.gatoApi.sendFlyoutAction({ type: 'set-minutes', minutes: mins });
    }
  });

  attachScrubber(breakScrubber, breakMinutesInput, {
    onChange(mins) {
      updateBreakPresetHighlight(mins);
    }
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
    inputLockReleaseTimer = setTimeout(() => {
      inputLockReleaseTimer = null;
      const stillFocused =
        document.activeElement === minutesInput ||
        document.activeElement === breakMinutesInput ||
        document.activeElement === taskInput ||
        document.activeElement === shortcutCaptureInput;
      window.gatoApi.setFlyoutInputLock(stillFocused || shortcutModalOpen);
    }, 60);
  }

  tabFocusBtn.addEventListener('click', () => {
    pulseClickFeedback(tabFocusBtn, 1250);
    setSetupTab('focus');
  });

  tabBreakBtn.addEventListener('click', () => {
    pulseClickFeedback(tabBreakBtn, 1020);
    setSetupTab('break');
  });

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

  breakMinutesInput.addEventListener('focus', () => {
    onInputFocus();
    breakMinutesInput.select();
  });
  breakMinutesInput.addEventListener('blur', () => {
    const clamped = clampMinutes(breakMinutesInput.value);
    breakMinutesInput.value = String(clamped);
    updateBreakPresetHighlight(clamped);
    onInputBlur();
  });
  breakMinutesInput.addEventListener('input', () => {
    updateBreakPresetHighlight(breakMinutesInput.value);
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
      pulseClickFeedback(btn, 1280);
      const mins = clampMinutes(btn.dataset.min);
      minutesInput.value = String(mins);
      pulseNumberTick(minutesInput);
      updatePresetHighlight(mins);
      window.gatoApi.sendFlyoutAction({ type: 'set-minutes', minutes: mins });
    });
  }

  for (const btn of breakPresetButtons) {
    btn.addEventListener('click', () => {
      pulseClickFeedback(btn, 1080);
      const mins = clampMinutes(btn.dataset.breakMin);
      breakMinutesInput.value = String(mins);
      pulseNumberTick(breakMinutesInput);
      updateBreakPresetHighlight(mins);
    });
  }

  focusSetupForm.addEventListener('submit', (event) => {
    event.preventDefault();
    pulseClickFeedback(document.getElementById('start-btn'), 1400);
    const mins = clampMinutes(minutesInput.value);
    const task = sanitizeTaskInput(taskInput.value);
    window.gatoApi.sendFlyoutAction({ type: 'start', minutes: mins, task });
  });

  breakSetupForm.addEventListener('submit', (event) => {
    event.preventDefault();
    pulseClickFeedback(document.getElementById('start-break-btn'), 1120);
    const mins = clampMinutes(breakMinutesInput.value);
    window.gatoApi.sendFlyoutAction({ type: 'start-break', minutes: mins });
  });

  pauseBtn.addEventListener('click', () => {
    pulseClickFeedback(pauseBtn, 1180);
    window.gatoApi.sendFlyoutAction({ type: 'toggle-pause' });
  });

  abandonBtn.addEventListener('click', () => {
    pulseClickFeedback(abandonBtn, 920);
    window.gatoApi.sendFlyoutAction({ type: 'abandon' });
  });

  alarmAckBtn.addEventListener('click', () => {
    pulseClickFeedback(alarmAckBtn, 1240);
    window.gatoApi.sendFlyoutAction({ type: 'ack-alarm' });
  });

  logBtn.addEventListener('click', () => {
    pulseClickFeedback(logBtn, 1340);
    window.gatoApi.sendFlyoutAction({ type: 'log' });
  });

  skipBtn.addEventListener('click', () => {
    pulseClickFeedback(skipBtn, 960);
    window.gatoApi.sendFlyoutAction({ type: 'skip' });
  });

  logNeedBreakBtn.addEventListener('click', () => {
    pulseClickFeedback(logNeedBreakBtn, 1060);
    setSetupTab('break');
    window.gatoApi.sendFlyoutAction({ type: 'open-break-setup' });
  });

  logTargetEl.addEventListener('click', () => {
    window.gatoApi.chooseLogTarget().catch(() => {});
  });

  muteBtn.addEventListener('click', () => {
    window.gatoApi.setMuted(!isMuted).catch(() => {});
  });

  function setLorePopoverOpen(open) {
    const next = Boolean(open);
    lorePopover.hidden = !next;
    brandLoreBtn.classList.toggle('is-open', next);
    brandLoreBtn.setAttribute('aria-expanded', String(next));
  }

  brandLoreBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    pulseClickFeedback(brandLoreBtn, 1300);
    setLorePopoverOpen(lorePopover.hidden);
  });

  lorePopover.addEventListener('click', (event) => {
    event.stopPropagation();
    setLorePopoverOpen(false);
  });

  flyoutRoot.addEventListener('click', () => {
    if (!lorePopover.hidden) {
      setLorePopoverOpen(false);
    }
  });

  closeBtn.addEventListener('click', () => {
    setLorePopoverOpen(false);
    shortcutModalOpen = false;
    window.gatoApi.setFlyoutInputLock(false);
    window.gatoApi.closeFlyout();
  });

  // Hide/Show Shortcut Recorder
  function acceleratorFromKeyEvent(event) {
    const mods = [];
    if (event.ctrlKey) mods.push('Ctrl');
    if (event.altKey) mods.push('Alt');
    if (event.shiftKey) mods.push('Shift');

    const ignoredKeys = new Set(['Control', 'Alt', 'Shift', 'Meta', 'OS', 'Dead']);
    if (ignoredKeys.has(event.key)) {
      return null;
    }

    let keyName = event.key;
    if (keyName === ' ') keyName = 'Space';
    else if (keyName.length === 1) keyName = keyName.toUpperCase();

    if (!event.ctrlKey && !event.altKey) {
      return { error: 'Include Ctrl or Alt.' };
    }
    return { accelerator: [...mods, keyName].join('+') };
  }

  function closeShortcutView() {
    shortcutModalOpen = false;
    window.gatoApi.setFlyoutInputLock(false);
    showActiveView(currentState);
  }

  shortcutCaptureInput.addEventListener('focus', onInputFocus);
  shortcutCaptureInput.addEventListener('blur', onInputBlur);
  shortcutCaptureInput.addEventListener('keydown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const parsed = acceleratorFromKeyEvent(event);
    if (!parsed) return;
    if (parsed.error) {
      shortcutErrorEl.textContent = parsed.error;
      shortcutErrorEl.hidden = false;
      return;
    }
    shortcutErrorEl.hidden = true;
    draftShortcut = parsed.accelerator;
    shortcutCaptureInput.value = draftShortcut;
  });

  shortcutSaveBtn.addEventListener('click', async () => {
    const res = await window.gatoApi.setToggleShortcut(draftShortcut);
    if (!res || !res.ok) {
      shortcutErrorEl.textContent = res?.error || 'Could not register shortcut.';
      shortcutErrorEl.hidden = false;
      return;
    }
    currentShortcut = res.toggleShortcut;
    closeShortcutView();
  });

  shortcutCancelBtn.addEventListener('click', () => {
    closeShortcutView();
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!lorePopover.hidden) {
        setLorePopoverOpen(false);
        return;
      }
      if (shortcutModalOpen) {
        closeShortcutView();
        return;
      }
      window.gatoApi.closeFlyout();
      return;
    }
    if (shortcutModalOpen) {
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

  window.gatoApi.onOpenShortcutModal(() => {
    shortcutModalOpen = true;
    draftShortcut = currentShortcut;
    shortcutCaptureInput.value = currentShortcut;
    shortcutErrorEl.hidden = true;
    window.gatoApi.setFlyoutInputLock(true);
    showActiveView('shortcut');
    shortcutCaptureInput.focus();
  });

  function applyConfigToUi(cfg) {
    logTargetEl.textContent = formatTargetSummary(cfg?.logTarget);
    applyMuteState(cfg?.muted);
    applyTheme(cfg?.theme);
    if (cfg?.toggleShortcut) {
      currentShortcut = cfg.toggleShortcut;
    }
    if (typeof cfg?.todayCount === 'number') {
      applyTodayCount(cfg.todayCount);
    }
  }

  window.gatoApi.onConfigUpdated(applyConfigToUi);

  window.gatoApi
    .getConfig()
    .then(applyConfigToUi)
    .catch(() => {});
})();
