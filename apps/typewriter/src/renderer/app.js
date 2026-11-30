(function () {
  const widgetRoot = document.getElementById('widget-root');
  const confettiLayer = document.getElementById('confetti-layer');
  const paperCarriage = document.getElementById('paper-carriage');
  const paperSheet = document.getElementById('paper-sheet');
  const paperHeader = document.getElementById('paper-header');
  const paperDivider = document.getElementById('paper-divider');
  const paperBody = document.getElementById('paper-body');
  const focusNavBar = document.getElementById('focus-nav-bar');
  const focusPrevBtn = document.getElementById('focus-prev-btn');
  const focusPositionText = document.getElementById('focus-position-text');
  const focusNextBtn = document.getElementById('focus-next-btn');
  const undoToast = document.getElementById('undo-toast');
  const undoToastLabel = document.getElementById('undo-toast-label');
  const undoToastBtn = document.getElementById('undo-toast-btn');
  const paperAllDone = document.getElementById('paper-all-done');
  const paperCompliment = document.getElementById('paper-compliment');

  const LOCK_IN_COMPLIMENTS = [
    'locked in. clean sweep.',
    'all keys struck. well played.',
    'solid session. gato approves.',
    'another plan in the books.',
    'ink dry. clean page.',
    'zero tasks left in the queue.',
    'carriage returned. take a breather.'
  ];
  let lastComplimentIdx = -1;

  function pickCompliment() {
    let idx = Math.floor(Math.random() * LOCK_IN_COMPLIMENTS.length);
    if (LOCK_IN_COMPLIMENTS.length > 1 && idx === lastComplimentIdx) {
      idx = (idx + 1) % LOCK_IN_COMPLIMENTS.length;
    }
    lastComplimentIdx = idx;
    return LOCK_IN_COMPLIMENTS[idx];
  }

  const statusOpenBtn = document.getElementById('status-open-btn');
  const statusNewBtn = document.getElementById('status-new-btn');
  const progressText = document.getElementById('progress-text');
  const statusAddBtn = document.getElementById('status-add-btn');
  const modeToggleBtn = document.getElementById('mode-toggle-btn');
  const statusGatoBtn = document.getElementById('status-gato-btn');
  const muteToggleBtn = document.getElementById('mute-toggle-btn');

  const idlePanel = document.getElementById('idle-panel');
  const idlePlanInput = document.getElementById('idle-plan-input');
  const idlePrintBtn = document.getElementById('idle-print-btn');
  const idleOpenBtn = document.getElementById('idle-open-btn');
  const recentPlansWrap = document.getElementById('recent-plans-wrap');
  const recentPlansList = document.getElementById('recent-plans-list');
  const idleError = document.getElementById('idle-error');

  const quickAddBar = document.getElementById('quick-add-bar');
  const quickAddInput = document.getElementById('quick-add-input');
  const quickAddTarget = document.getElementById('quick-add-target');
  const quickAddCancel = document.getElementById('quick-add-cancel');

  const keyboardBank = document.getElementById('keyboard-bank');
  const keycapEls = Array.from(keyboardBank.querySelectorAll('.keycap, .spacebar'));
  const themeOrbLeftBtn = document.getElementById('theme-orb-left');
  const themeOrbRightBtn = document.getElementById('theme-orb-right');

  const modalComplete = document.getElementById('modal-complete');
  const sessionNoteInput = document.getElementById('session-note-input');
  const saveNoteBtn = document.getElementById('save-note-btn');
  const skipNoteBtn = document.getElementById('skip-note-btn');

  const modalAbort = document.getElementById('modal-abort');
  const abortLogBtn = document.getElementById('abort-log-btn');
  const abortDiscardBtn = document.getElementById('abort-discard-btn');
  const abortCancelBtn = document.getElementById('abort-cancel-btn');

  const modalShortcut = document.getElementById('modal-shortcut');
  const shortcutCaptureInput = document.getElementById('shortcut-capture-input');
  const shortcutError = document.getElementById('shortcut-error');
  const shortcutSaveBtn = document.getElementById('shortcut-save-btn');
  const shortcutCancelBtn = document.getElementById('shortcut-cancel-btn');

  const modalGatoBusy = document.getElementById('modal-gato-busy');
  const gatoBusyText = document.getElementById('gato-busy-text');
  const gatoBusyReplaceBtn = document.getElementById('gato-busy-replace-btn');
  const gatoBusyCancelBtn = document.getElementById('gato-busy-cancel-btn');

  const modalGatoDone = document.getElementById('modal-gato-done');
  const gatoDoneText = document.getElementById('gato-done-text');
  const gatoDoneCheckBtn = document.getElementById('gato-done-check-btn');
  const gatoDoneKeepBtn = document.getElementById('gato-done-keep-btn');

  const modalGatoEarly = document.getElementById('modal-gato-early');
  const gatoEarlyText = document.getElementById('gato-early-text');
  const gatoEarlyLogBtn = document.getElementById('gato-early-log-btn');
  const gatoEarlyStopBtn = document.getElementById('gato-early-stop-btn');
  const gatoEarlyKeepBtn = document.getElementById('gato-early-keep-btn');

  let activeSession = null;
  let currentMode = 'focused';
  let currentTheme = 'ginger';
  let currentShortcut = 'Ctrl+Alt+T';
  let draftShortcut = 'Ctrl+Alt+T';
  let isMuted = false;
  let isDragging = false;
  let isFocusedTransition = false;
  let completionHandled = false;
  let printRunId = 0;
  let focusedTaskIndex = null;
  let editingTaskIndex = null;
  let undoStack = [];
  let undoToastTimer = null;
  let gatoStatus = { connected: false, snapshot: null };
  let pendingGatoRequest = null;
  let pendingGatoDoneTask = null;
  let lastIgnoreMouse = null;

  function shouldCaptureMouseAtTarget(target) {
    if (isDragging || isModalOpen()) {
      return true;
    }
    if (!target || typeof target.closest !== 'function') {
      return false;
    }
    return Boolean(target.closest('#typewriter-machine, #paper-carriage:not([hidden]), .modal-backdrop:not([hidden])'));
  }

  function syncMousePassThrough(shouldCapture) {
    const ignore = !shouldCapture;
    if (ignore === lastIgnoreMouse) {
      return;
    }
    lastIgnoreMouse = ignore;
    window.typewriterApi.setIgnoreMouse(ignore);
  }

  const activeTimers = new Set();

  function scheduleTimer(fn, delayMs) {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, delayMs);
    activeTimers.add(id);
    return id;
  }

  function clearScheduledTimers() {
    for (const id of activeTimers) {
      clearTimeout(id);
    }
    activeTimers.clear();
  }

  const THEME_LABELS = {
    ginger: 'Cozy Gato Ginger',
    classic: 'Classic Red',
    midnight: 'Midnight AMOLED'
  };

  function updateThemeOrbs(activeTheme) {
    const others = ['ginger', 'classic', 'midnight'].filter((t) => t !== activeTheme);
    const [leftTheme, rightTheme] = others;
    if (themeOrbLeftBtn && leftTheme) {
      themeOrbLeftBtn.dataset.orbTheme = leftTheme;
      const label = `Switch to ${THEME_LABELS[leftTheme]}`;
      themeOrbLeftBtn.title = label;
      themeOrbLeftBtn.setAttribute('aria-label', label);
    }
    if (themeOrbRightBtn && rightTheme) {
      themeOrbRightBtn.dataset.orbTheme = rightTheme;
      const label = `Switch to ${THEME_LABELS[rightTheme]}`;
      themeOrbRightBtn.title = label;
      themeOrbRightBtn.setAttribute('aria-label', label);
    }
  }

  function applyTheme(theme) {
    const valid = theme === 'classic' || theme === 'midnight' ? theme : 'ginger';
    currentTheme = valid;
    document.documentElement.setAttribute('data-theme', valid);
    updateThemeOrbs(valid);
  }

  function applyMuted(muted) {
    isMuted = Boolean(muted);
    window.TypewriterAudio.setMuted(isMuted);
    muteToggleBtn.classList.toggle('is-muted', isMuted);
    const label = isMuted ? 'Unmute sounds' : 'Mute sounds';
    muteToggleBtn.title = label;
    muteToggleBtn.setAttribute('aria-label', label);
  }

  function updateStatusBar() {
    const hasPlan = Boolean(activeSession);
    const done = activeSession ? activeSession.completedCount : 0;
    const total = activeSession ? activeSession.totalCount : 0;
    progressText.textContent = hasPlan ? `${done}/${total} done` : 'typewriter';
    statusOpenBtn.hidden = !hasPlan;
    statusNewBtn.hidden = !hasPlan;
    statusAddBtn.hidden = !hasPlan;
    modeToggleBtn.hidden = !hasPlan;

    const isList = currentMode === 'list';
    modeToggleBtn.classList.toggle('is-active', isList);
    const modeLabel = isList ? 'Focus mode (Tab)' : 'Show full list (Tab)';
    modeToggleBtn.title = modeLabel;
    modeToggleBtn.setAttribute('aria-label', modeLabel);
  }

  function pulseKeycapEl(keyEl) {
    if (!keyEl) return;
    keyEl.classList.add('is-pressed');
    scheduleTimer(() => {
      keyEl.classList.remove('is-pressed');
    }, 85);
  }

  function pulseRandomKeycap() {
    if (keycapEls.length === 0) {
      return;
    }
    const keyEl = keycapEls[Math.floor(Math.random() * keycapEls.length)];
    pulseKeycapEl(keyEl);
  }

  function pulseKeycapForKey(key) {
    if (!key) return;
    if (key === ' ') {
      const spaceEl = keyboardBank.querySelector('.spacebar');
      pulseKeycapEl(spaceEl);
      return;
    }
    const upper = String(key).toUpperCase();
    const match = keycapEls.find((el) => el.textContent.trim().toUpperCase() === upper);
    pulseKeycapEl(match || null);
  }

  function insertTextIntoInput(inputEl, text) {
    const start = Number.isInteger(inputEl.selectionStart) ? inputEl.selectionStart : inputEl.value.length;
    const end = Number.isInteger(inputEl.selectionEnd) ? inputEl.selectionEnd : inputEl.value.length;
    const before = inputEl.value.slice(0, start);
    const after = inputEl.value.slice(end);
    inputEl.value = `${before}${text}${after}`;
    const nextCursor = start + text.length;
    inputEl.setSelectionRange(nextCursor, nextCursor);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.focus();
  }

  function showIdleError(message = "couldn't read this plan :(") {
    idleError.textContent = message;
    idleError.hidden = false;
    window.typewriterApi.shakeWindow().catch(() => {});
  }

  function clearIdleError() {
    idleError.hidden = true;
  }

  function hideModals() {
    modalComplete.hidden = true;
    modalAbort.hidden = true;
    modalShortcut.hidden = true;
    modalGatoBusy.hidden = true;
    modalGatoDone.hidden = true;
    modalGatoEarly.hidden = true;
  }

  function isModalOpen() {
    return (
      !modalComplete.hidden ||
      !modalAbort.hidden ||
      !modalShortcut.hidden ||
      !modalGatoBusy.hidden ||
      !modalGatoDone.hidden ||
      !modalGatoEarly.hidden
    );
  }

  function clearConfetti() {
    confettiLayer.innerHTML = '';
  }

  function hideUndoToast() {
    if (undoToastTimer) {
      clearTimeout(undoToastTimer);
      undoToastTimer = null;
    }
    undoToast.hidden = true;
  }

  function showUndoToast(label) {
    if (undoToastTimer) {
      clearTimeout(undoToastTimer);
    }
    undoToastLabel.textContent = label;
    undoToast.hidden = false;
    undoToastTimer = setTimeout(() => {
      undoToastTimer = null;
      undoToast.hidden = true;
    }, 4500);
  }

  function pushUndoEntry(entry, label) {
    undoStack.push(entry);
    if (undoStack.length > 15) {
      undoStack.shift();
    }
    showUndoToast(label);
  }

  async function refreshRecentPlans() {
    if (activeSession) {
      return;
    }
    try {
      const plans = await window.typewriterApi.listRecentPlans();
      recentPlansList.innerHTML = '';
      if (!Array.isArray(plans) || plans.length === 0) {
        recentPlansWrap.hidden = true;
        return;
      }

      for (const item of plans.slice(0, 5)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'recent-plan-item';
        btn.title = item.filename;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'recent-plan-title';
        titleSpan.textContent = item.title;

        const countSpan = document.createElement('span');
        countSpan.className = 'recent-plan-count';
        countSpan.textContent = item.allDone ? '✓' : `${item.completedCount}/${item.totalCount}`;

        btn.appendChild(titleSpan);
        btn.appendChild(countSpan);
        btn.addEventListener('click', async () => {
          const loaded = await window.typewriterApi.loadStoredPlan(item.planPath);
          if (loaded && loaded.ok) {
            await loadSessionIntoView(loaded, { animatePrint: true });
          } else {
            showIdleError(loaded?.error || "couldn't open plan");
          }
        });
        recentPlansList.appendChild(btn);
      }
      recentPlansWrap.hidden = false;
    } catch {
      recentPlansWrap.hidden = true;
    }
  }

  function createPawCheckSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('class', 'paw-check-svg');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');

    const blocks = [
      [1, 4, 2, 2],
      [3, 1, 2, 3],
      [7, 1, 2, 3],
      [9, 4, 2, 2],
      [4, 5, 4, 1],
      [3, 6, 6, 4],
      [4, 10, 4, 1]
    ];
    for (const [x, y, w, h] of blocks) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
      r.setAttribute('fill', 'currentColor');
      svg.appendChild(r);
    }
    return svg;
  }

  function createGatoActionSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 14 13');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '14');
    svg.setAttribute('class', 'task-gato-svg');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');

    const parts = [
      // Ears + head outline
      [1, 1, 2, 3, 'var(--ink)'],
      [11, 1, 2, 3, 'var(--ink)'],
      [3, 2, 2, 2, 'var(--ink)'],
      [9, 2, 2, 2, 'var(--ink)'],
      [1, 4, 12, 7, 'var(--ink)'],
      [2, 11, 10, 1, 'var(--ink)'],
      // Warm ginger cat fur
      [2, 2, 1, 2, 'var(--accent-bright)'],
      [11, 2, 1, 2, 'var(--accent-bright)'],
      [2, 4, 10, 6, 'var(--accent-bright)'],
      [3, 10, 8, 1, 'var(--accent-bright)'],
      // Cream muzzle
      [4, 7, 6, 3, 'var(--cream)'],
      // Eyes & nose
      [4, 5, 1, 2, 'var(--ink)'],
      [9, 5, 1, 2, 'var(--ink)'],
      [6, 7, 2, 1, 'var(--accent)']
    ];
    for (const [x, y, w, h, fill] of parts) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
      r.setAttribute('fill', fill);
      svg.appendChild(r);
    }
    return svg;
  }

  function emitSparkles(rowEl) {
    const checkboxEl = rowEl.querySelector('.task-checkbox');
    const originX = checkboxEl ? checkboxEl.offsetLeft + 6 : 6;
    const originY = checkboxEl ? checkboxEl.offsetTop + 6 : 8;
    const vectors = [
      [-14, -14],
      [0, -18],
      [14, -14],
      [-16, 4],
      [16, 4],
      [8, 14]
    ];

    for (const [sx, sy] of vectors) {
      const spark = document.createElement('span');
      spark.className = 'sparkle-piece';
      spark.style.left = `${originX}px`;
      spark.style.top = `${originY}px`;
      spark.style.setProperty('--sx', `${sx}px`);
      spark.style.setProperty('--sy', `${sy}px`);
      rowEl.appendChild(spark);
      scheduleTimer(() => spark.remove(), 480);
    }
  }

  function emitConfettiBurst() {
    clearConfetti();
    const paletteVars = [
      'var(--confetti-1)',
      'var(--confetti-2)',
      'var(--confetti-3)',
      'var(--confetti-4)',
      'var(--confetti-5)'
    ];
    const width = 380;

    for (let i = 0; i < 40; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      const startX = 20 + Math.floor(Math.random() * width);
      const startY = 12 + Math.floor(Math.random() * 140);
      const dx = Math.floor(Math.random() * 90) - 45;
      const dy = 180 + Math.floor(Math.random() * 200);
      const duration = (1.1 + Math.random() * 0.7).toFixed(2);
      const delay = (Math.random() * 0.25).toFixed(2);

      piece.style.left = `${startX}px`;
      piece.style.top = `${startY}px`;
      piece.style.background = paletteVars[i % paletteVars.length];
      piece.style.setProperty('--dx', `${dx}px`);
      piece.style.setProperty('--dy', `${dy}px`);
      piece.style.setProperty('--fall-duration', `${duration}s`);
      piece.style.animationDelay = `${delay}s`;
      confettiLayer.appendChild(piece);
      scheduleTimer(() => piece.remove(), 2200);
    }
  }

  function createSectionHeaderEl(title, allDone, { pendingReveal = false } = {}) {
    const headerRow = document.createElement('div');
    headerRow.className = `section-header-row print-line${pendingReveal ? ' is-pending-reveal' : ''}`;

    const label = document.createElement('span');
    label.className = 'section-label';
    label.textContent = title || '';
    headerRow.appendChild(label);

    if (allDone) {
      const stamp = document.createElement('span');
      stamp.className = 'done-stamp';
      stamp.textContent = 'done!';
      headerRow.appendChild(stamp);
    }

    return headerRow;
  }

  function getActiveGatoLiveBadgeText(task) {
    if (!activeSession || !gatoStatus?.connected || !gatoStatus?.snapshot) {
      return null;
    }
    const snap = gatoStatus.snapshot;
    if (snap.state !== 'timer' || snap.mode === 'break') {
      return null;
    }
    const linked = snap.linkedTask;
    if (
      !linked ||
      linked.planPath !== activeSession.planPath ||
      linked.taskIndex !== task.index
    ) {
      return null;
    }
    return snap.isPaused ? `🐱 PAUSED` : `🐱 ${snap.remainingText || '00:00'}`;
  }

  function isTaskCurrentlyRunningInGato(taskIndex) {
    if (!activeSession || !gatoStatus?.connected || !gatoStatus?.snapshot) {
      return false;
    }
    const snap = gatoStatus.snapshot;
    if (snap.state !== 'timer' || snap.mode === 'break') {
      return false;
    }
    const linked = snap.linkedTask;
    return Boolean(
      linked &&
      linked.planPath === activeSession.planPath &&
      linked.taskIndex === taskIndex
    );
  }

  function openEarlyFinishPrompt(task) {
    const remaining = gatoStatus?.snapshot?.remainingText || '';
    const timeHint = remaining ? ` (${remaining} left)` : '';
    gatoEarlyText.textContent = `gatodoro is still timing "${task.text}"${timeHint}. would you like to wrap up its timer too?`;
    modalGatoEarly.hidden = false;
    syncMousePassThrough(true);
    gatoEarlyLogBtn.focus();
  }

  function updateGatoFocusState() {
    const snap = gatoStatus?.connected ? gatoStatus.snapshot : null;
    const isFocusing = Boolean(snap && snap.state === 'timer' && !snap.isPaused && snap.mode !== 'break');
    widgetRoot.classList.toggle('is-gato-focusing', isFocusing);
    if (statusGatoBtn) {
      const connected = Boolean(gatoStatus?.connected);
      statusGatoBtn.classList.toggle('is-connected', connected);
      statusGatoBtn.title = connected ? 'Open Gatodoro (connected)' : 'Launch Gatodoro';
    }
  }

  function updateLiveGatoBadgesInPlace() {
    updateGatoFocusState();
    if (!activeSession) {
      return;
    }
    const rows = paperBody.querySelectorAll('.task-row');
    for (const row of rows) {
      const idx = Number(row.dataset.taskIndex);
      const task = activeSession.tasks[idx];
      if (!task) continue;

      const textWrap = row.querySelector('.task-text-wrap');
      if (!textWrap) continue;
      let badgesWrap = textWrap.querySelector('.task-badges');
      let liveEl = textWrap.querySelector('.live-gato-badge');
      const liveText = getActiveGatoLiveBadgeText(task);
      const gatoBtn = row.querySelector('.focus-gato-btn');
      if (gatoBtn) {
        gatoBtn.classList.toggle('is-running-in-gato', Boolean(liveText));
      }

      if (liveText) {
        if (!badgesWrap) {
          badgesWrap = document.createElement('span');
          badgesWrap.className = 'task-badges';
          textWrap.appendChild(badgesWrap);
        }
        if (!liveEl) {
          liveEl = document.createElement('span');
          liveEl.className = 'live-gato-badge';
          badgesWrap.appendChild(liveEl);
        }
        liveEl.textContent = liveText;
      } else if (liveEl) {
        liveEl.remove();
        if (badgesWrap && badgesWrap.children.length === 0) {
          badgesWrap.remove();
        }
      }
    }
  }

  async function sendTaskToGato(task, { autoStart = false, replaceIfActive = false } = {}) {
    if (!activeSession || !task) {
      return;
    }
    const payload = {
      task: task.text,
      linkedTask: {
        planPath: activeSession.planPath,
        taskIndex: task.index,
        fullText: task.text
      },
      autoStart,
      replaceIfActive
    };

    const res = await window.typewriterApi.focusTaskInGato(payload);
    if (res && res.busy) {
      pendingGatoRequest = payload;
      gatoBusyText.textContent = `gatodoro is running "${res.activeTask || 'focus'}" (${res.remainingText || ''}) — replace with "${task.text}"?`;
      modalGatoBusy.hidden = false;
      gatoBusyReplaceBtn.focus();
      return;
    }

    if (!res || !res.ok) {
      window.typewriterApi.shakeWindow().catch(() => {});
      return;
    }

    window.TypewriterAudio.playPrintTick();
  }

  function startInlineTaskEdit(task, rowEl) {
    if (!activeSession || editingTaskIndex !== null || isModalOpen()) {
      return;
    }
    editingTaskIndex = task.index;
    const textWrap = rowEl.querySelector('.task-text-wrap');
    if (!textWrap) {
      editingTaskIndex = null;
      return;
    }

    textWrap.innerHTML = '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'task-inline-input';
    input.value = task.text;
    input.setAttribute('aria-label', 'Edit task text');
    textWrap.appendChild(input);

    let finished = false;
    async function commitEdit(save) {
      if (finished) return;
      finished = true;
      editingTaskIndex = null;

      const nextText = input.value.trim();
      if (!save || !nextText || nextText === task.text) {
        renderPlanContent({ pendingReveal: false });
        return;
      }

      const prevScrollTop = paperBody.scrollTop;
      const updated = await window.typewriterApi.editTask(
        activeSession.planPath,
        task.index,
        nextText
      );
      if (updated && updated.ok) {
        activeSession = updated;
        window.TypewriterAudio.playPrintTick();
      } else {
        window.typewriterApi.shakeWindow().catch(() => {});
      }
      renderPlanContent({ pendingReveal: false });
      paperBody.scrollTop = prevScrollTop;
    }

    input.addEventListener('click', (event) => event.stopPropagation());
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        commitEdit(true).catch(() => {});
      } else if (event.key === 'Escape') {
        event.preventDefault();
        commitEdit(false).catch(() => {});
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
        pulseKeycapForKey(event.key);
        window.TypewriterAudio.playPrintTick();
      }
    });
    input.addEventListener('blur', () => {
      commitEdit(true).catch(() => {});
    });

    input.focus();
    input.select();
  }

  async function handleDeleteTask(task) {
    if (!activeSession || activeSession.tasks.length <= 1 || isModalOpen()) {
      window.typewriterApi.shakeWindow().catch(() => {});
      return;
    }

    const prevScrollTop = paperBody.scrollTop;
    const res = await window.typewriterApi.deleteTask(activeSession.planPath, task.index);
    if (!res || !res.ok) {
      window.typewriterApi.shakeWindow().catch(() => {});
      return;
    }

    if (res.deletedTask) {
      pushUndoEntry(
        {
          type: 'restore-delete',
          planPath: activeSession.planPath,
          deletedTask: res.deletedTask
        },
        'task deleted'
      );
    }

    activeSession = res;
    if (focusedTaskIndex === task.index) {
      focusedTaskIndex = null;
    } else if (focusedTaskIndex !== null && focusedTaskIndex > task.index) {
      focusedTaskIndex -= 1;
    }

    window.TypewriterAudio.playUncheck();
    updateStatusBar();
    renderPlanContent({ pendingReveal: false });
    paperBody.scrollTop = prevScrollTop;

    if (activeSession.allDone && !completionHandled) {
      triggerCompletionCelebration();
    }
  }

  function startTaskDragReorder(fromIndex, sourceRow, downEvent) {
    downEvent.preventDefault();
    downEvent.stopPropagation();
    if (!activeSession || currentMode !== 'list' || editingTaskIndex !== null) return;

    const allRows = Array.from(paperBody.querySelectorAll('.task-row'));
    let dropTargetIndex = fromIndex;
    let dropAfter = false;

    sourceRow.classList.add('is-drag-source');

    function clearDropIndicators() {
      for (const r of allRows) {
        r.classList.remove('is-drop-before', 'is-drop-after');
      }
    }

    function onMove(moveEvent) {
      clearDropIndicators();
      const pointerY = moveEvent.clientY;
      let bestRow = null;
      let bestDist = Infinity;

      for (const row of allRows) {
        const rect = row.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const dist = Math.abs(pointerY - midY);
        if (dist < bestDist) {
          bestDist = dist;
          bestRow = row;
          dropAfter = pointerY > midY;
        }
      }

      if (bestRow) {
        dropTargetIndex = Number(bestRow.dataset.taskIndex);
        bestRow.classList.add(dropAfter ? 'is-drop-after' : 'is-drop-before');
      }
    }

    async function onUp() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      sourceRow.classList.remove('is-drag-source');
      clearDropIndicators();

      let toIndex = dropAfter ? dropTargetIndex + 1 : dropTargetIndex;
      if (fromIndex < toIndex) {
        toIndex -= 1;
      }
      toIndex = Math.max(0, Math.min(activeSession.tasks.length - 1, toIndex));
      if (toIndex === fromIndex) {
        return;
      }

      const prevScrollTop = paperBody.scrollTop;
      const updated = await window.typewriterApi.reorderTask(
        activeSession.planPath,
        fromIndex,
        toIndex
      );
      if (updated && updated.ok) {
        activeSession = updated;
        window.TypewriterAudio.playPrintTick();
        updateStatusBar();
        renderPlanContent({ pendingReveal: false });
        paperBody.scrollTop = prevScrollTop;
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  function createTaskRowEl(task, { pendingReveal = false, slideIn = false, showListControls = false } = {}) {
    const row = document.createElement('div');
    row.className = 'task-row print-line';
    row.dataset.taskIndex = String(task.index);
    if (task.done) row.classList.add('is-checked');
    if (pendingReveal) row.classList.add('is-pending-reveal');
    if (slideIn) row.classList.add('is-sliding-in');

    const checkbox = document.createElement('span');
    checkbox.className = 'task-checkbox';
    checkbox.setAttribute('role', 'checkbox');
    checkbox.setAttribute('aria-checked', String(Boolean(task.done)));
    checkbox.appendChild(createPawCheckSvg());

    const textWrap = document.createElement('span');
    textWrap.className = 'task-text-wrap';
    const textSpan = document.createElement('span');
    textSpan.className = 'task-text';
    textSpan.textContent = task.text;
    textSpan.addEventListener('dblclick', (event) => {
      event.stopPropagation();
      startInlineTaskEdit(task, row);
    });
    textWrap.appendChild(textSpan);

    const liveText = getActiveGatoLiveBadgeText(task);
    if ((task.pomodoros && task.pomodoros > 0) || liveText) {
      const badges = document.createElement('span');
      badges.className = 'task-badges';
      if (task.pomodoros && task.pomodoros > 0) {
        const pomo = document.createElement('span');
        pomo.className = 'pomo-badge';
        pomo.textContent = `🍅×${task.pomodoros}`;
        badges.appendChild(pomo);
      }
      if (liveText) {
        const live = document.createElement('span');
        live.className = 'live-gato-badge';
        live.textContent = liveText;
        badges.appendChild(live);
      }
      textWrap.appendChild(badges);
    }

    const actions = document.createElement('span');
    actions.className = 'task-actions';

    if (!task.done) {
      const focusGatoBtn = document.createElement('button');
      focusGatoBtn.type = 'button';
      focusGatoBtn.className = 'task-action-btn focus-gato-btn';
      if (liveText) {
        focusGatoBtn.classList.add('is-running-in-gato');
      }
      focusGatoBtn.title = 'Focus in Gatodoro (Shift+click to start immediately)';
      focusGatoBtn.setAttribute('aria-label', 'Focus task in Gatodoro');
      focusGatoBtn.appendChild(createGatoActionSvg());
      focusGatoBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        sendTaskToGato(task, { autoStart: event.shiftKey }).catch(() => {});
      });
      actions.appendChild(focusGatoBtn);
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'task-action-btn edit-task-btn';
    editBtn.title = 'Edit task (or double-click text)';
    editBtn.setAttribute('aria-label', 'Edit task');
    editBtn.textContent = '✎';
    editBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      startInlineTaskEdit(task, row);
    });
    actions.appendChild(editBtn);

    if (showListControls && activeSession && activeSession.tasks.length > 1) {
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'task-action-btn delete-task-btn';
      deleteBtn.title = 'Delete task';
      deleteBtn.setAttribute('aria-label', 'Delete task');
      deleteBtn.textContent = '✕';
      deleteBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        handleDeleteTask(task).catch(() => {});
      });
      actions.appendChild(deleteBtn);

      const dragHandle = document.createElement('span');
      dragHandle.className = 'task-drag-handle';
      dragHandle.title = 'Drag to slide task up or down';
      dragHandle.textContent = '⋮⋮';
      dragHandle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        startTaskDragReorder(task.index, row, event);
      });
      dragHandle.addEventListener('click', (event) => {
        event.stopPropagation();
      });
      actions.appendChild(dragHandle);
    }

    row.appendChild(checkbox);
    row.appendChild(textWrap);
    row.appendChild(actions);

    row.addEventListener('click', () => {
      if (editingTaskIndex !== null) {
        return;
      }
      handleTaskClick(task.index, row);
    });

    return row;
  }

  function getIncompleteTasks(session) {
    if (!session || !Array.isArray(session.tasks)) {
      return [];
    }
    return session.tasks.filter((task) => !task.done);
  }

  function getFocusedTask(session) {
    const incomplete = getIncompleteTasks(session);
    if (incomplete.length === 0) {
      focusedTaskIndex = null;
      return null;
    }
    const match = incomplete.find((t) => t.index === focusedTaskIndex);
    if (match) {
      return match;
    }
    focusedTaskIndex = incomplete[0].index;
    return incomplete[0];
  }

  function cycleFocusedTask(delta) {
    if (!activeSession || currentMode !== 'focused' || isFocusedTransition || isModalOpen()) {
      return;
    }
    const incomplete = getIncompleteTasks(activeSession);
    if (incomplete.length <= 1) {
      return;
    }
    const currentPos = Math.max(
      0,
      incomplete.findIndex((t) => t.index === focusedTaskIndex)
    );
    const nextPos = (currentPos + delta + incomplete.length) % incomplete.length;
    focusedTaskIndex = incomplete[nextPos].index;
    window.TypewriterAudio.playPrintTick();
    renderPlanContent({ pendingReveal: false, slideFocusedTask: true });
  }

  function getSectionDoneState(session, sectionIndex) {
    const section = session.sections.find((sec) => sec.index === sectionIndex);
    return Boolean(section && section.allDone);
  }

  function updateFocusNavBar(session) {
    if (!session || currentMode !== 'focused') {
      focusNavBar.hidden = true;
      return;
    }
    const incomplete = getIncompleteTasks(session);
    if (incomplete.length <= 1) {
      focusNavBar.hidden = true;
      return;
    }
    const currentPos = Math.max(
      0,
      incomplete.findIndex((t) => t.index === focusedTaskIndex)
    );
    focusPositionText.textContent = `${currentPos + 1} / ${incomplete.length} left`;
    focusNavBar.hidden = false;
  }

  function renderPlanContent({ pendingReveal = false, slideFocusedTask = false } = {}) {
    if (!activeSession) {
      focusNavBar.hidden = true;
      return;
    }

    editingTaskIndex = null;
    paperHeader.textContent = `··· ${activeSession.title.toUpperCase()} ···`;
    paperHeader.classList.toggle('is-pending-reveal', pendingReveal);
    paperDivider.classList.toggle('is-pending-reveal', pendingReveal);
    paperBody.innerHTML = '';

    if (currentMode === 'list') {
      focusNavBar.hidden = true;
      paperAllDone.hidden = !activeSession.allDone;

      for (const section of activeSession.sections) {
        const sectionBlock = document.createElement('div');
        sectionBlock.className = 'section-block';
        if (section.title) {
          sectionBlock.appendChild(
            createSectionHeaderEl(section.title, section.allDone, { pendingReveal })
          );
        }
        for (const task of section.tasks) {
          sectionBlock.appendChild(
            createTaskRowEl(task, { pendingReveal, showListControls: true })
          );
        }
        paperBody.appendChild(sectionBlock);
      }
      return;
    }

    const nextTask = getFocusedTask(activeSession);
    if (!nextTask) {
      focusNavBar.hidden = true;
      paperAllDone.hidden = false;
      return;
    }

    paperAllDone.hidden = true;
    const sectionBlock = document.createElement('div');
    sectionBlock.className = 'section-block';
    if (nextTask.sectionTitle) {
      const sectionDone = getSectionDoneState(activeSession, nextTask.sectionIndex);
      sectionBlock.appendChild(
        createSectionHeaderEl(nextTask.sectionTitle, sectionDone, { pendingReveal })
      );
    }
    sectionBlock.appendChild(
      createTaskRowEl(nextTask, { pendingReveal, slideIn: slideFocusedTask })
    );
    paperBody.appendChild(sectionBlock);
    updateFocusNavBar(activeSession);
  }

  function triggerCompletionCelebration() {
    if (completionHandled || !activeSession || !activeSession.allDone) {
      return;
    }
    completionHandled = true;
    focusNavBar.hidden = true;
    paperCompliment.textContent = pickCompliment();
    paperAllDone.hidden = false;
    if (currentMode === 'focused') {
      paperBody.innerHTML = '';
    }
    window.TypewriterAudio.playCompletion();
    emitConfettiBurst();

    scheduleTimer(() => {
      if (!activeSession || !activeSession.allDone) {
        return;
      }
      sessionNoteInput.value = '';
      modalComplete.hidden = false;
      syncMousePassThrough(true);
      sessionNoteInput.focus();
    }, 1600);
  }

  async function handleUndo() {
    if (!activeSession || undoStack.length === 0 || isFocusedTransition || isModalOpen()) {
      return;
    }
    const entry = undoStack.pop();
    if (!entry || entry.planPath !== activeSession.planPath) {
      hideUndoToast();
      return;
    }

    let updated = null;
    if (entry.type === 'uncheck') {
      updated = await window.typewriterApi.toggleTask(entry.planPath, entry.taskIndex, false);
      if (updated && updated.ok) {
        focusedTaskIndex = entry.taskIndex;
      }
    } else if (entry.type === 'restore-delete') {
      updated = await window.typewriterApi.restoreDeletedTask(entry.planPath, entry.deletedTask);
      if (updated && updated.ok && entry.deletedTask) {
        focusedTaskIndex = entry.deletedTask.index;
      }
    }

    hideUndoToast();
    if (!updated || !updated.ok) {
      return;
    }

    activeSession = updated;
    completionHandled = false;
    window.TypewriterAudio.playUncheck();
    updateStatusBar();
    renderPlanContent({ pendingReveal: false, slideFocusedTask: currentMode === 'focused' });
  }

  async function handleTaskClick(taskIndex, rowEl) {
    if (!activeSession || isFocusedTransition || isModalOpen()) {
      return;
    }
    const targetTask = activeSession.tasks[taskIndex];
    if (!targetTask) {
      return;
    }

    const nextChecked = !targetTask.done;

    if (currentMode === 'focused') {
      if (!nextChecked) {
        return;
      }
      const runningInGato = isTaskCurrentlyRunningInGato(taskIndex);
      isFocusedTransition = true;
      const prevSectionIndex = targetTask.sectionIndex;
      const updated = await window.typewriterApi.toggleTask(activeSession.planPath, taskIndex, true);
      if (!updated || !updated.ok) {
        isFocusedTransition = false;
        return;
      }
      activeSession = updated;
      focusedTaskIndex = null;
      pushUndoEntry(
        { type: 'uncheck', planPath: activeSession.planPath, taskIndex },
        'checked off'
      );
      updateStatusBar();
      window.TypewriterAudio.playCheck();

      rowEl.classList.add('is-checked', 'is-checking');
      const cb = rowEl.querySelector('.task-checkbox');
      if (cb) cb.setAttribute('aria-checked', 'true');
      emitSparkles(rowEl);

      if (targetTask.sectionTitle && getSectionDoneState(activeSession, prevSectionIndex)) {
        const headerRow = paperBody.querySelector('.section-header-row');
        if (headerRow && !headerRow.querySelector('.done-stamp')) {
          const stamp = document.createElement('span');
          stamp.className = 'done-stamp';
          stamp.textContent = 'done!';
          headerRow.appendChild(stamp);
        }
      }

      scheduleTimer(() => {
        rowEl.classList.add('is-fading-out');
        scheduleTimer(() => {
          isFocusedTransition = false;
          if (!activeSession) {
            return;
          }
          if (runningInGato) {
            openEarlyFinishPrompt(targetTask);
            if (!activeSession.allDone) {
              window.TypewriterAudio.playPrintTick();
              renderPlanContent({ pendingReveal: false, slideFocusedTask: true });
            }
            return;
          }
          if (activeSession.allDone) {
            triggerCompletionCelebration();
          } else {
            window.TypewriterAudio.playPrintTick();
            renderPlanContent({ pendingReveal: false, slideFocusedTask: true });
          }
        }, 230);
      }, 750);
      return;
    }

    // Full-list mode toggle
    const runningInGato = nextChecked && isTaskCurrentlyRunningInGato(taskIndex);
    const prevScrollTop = paperBody.scrollTop;
    const updated = await window.typewriterApi.toggleTask(
      activeSession.planPath,
      taskIndex,
      nextChecked
    );
    if (!updated || !updated.ok) {
      return;
    }
    activeSession = updated;
    updateStatusBar();

    if (nextChecked) {
      pushUndoEntry(
        { type: 'uncheck', planPath: activeSession.planPath, taskIndex },
        'checked off'
      );
      window.TypewriterAudio.playCheck();
    } else {
      window.TypewriterAudio.playUncheck();
      completionHandled = false;
    }

    renderPlanContent({ pendingReveal: false });
    paperBody.scrollTop = prevScrollTop;

    if (nextChecked) {
      const newRow = paperBody.querySelector(`.task-row[data-task-index="${taskIndex}"]`);
      if (newRow) {
        newRow.classList.add('is-checking');
        emitSparkles(newRow);
      }
    }

    if (runningInGato) {
      openEarlyFinishPrompt(targetTask);
      return;
    }

    if (activeSession.allDone && !completionHandled) {
      triggerCompletionCelebration();
    }
  }

  function finishPrintRevealImmediately() {
    printRunId += 1;
    paperSheet.classList.remove('is-hidden-below');
    paperSheet.style.transform = 'translateY(0%)';
    for (const el of paperSheet.querySelectorAll('.is-pending-reveal')) {
      el.classList.remove('is-pending-reveal');
    }
  }

  function startPrintReveal(session) {
    const runId = ++printRunId;
    paperSheet.classList.add('is-hidden-below');
    paperSheet.style.transform = 'translateY(100%)';

    renderPlanContent({ pendingReveal: true });

    const revealLines = [
      paperHeader,
      paperDivider,
      ...Array.from(paperBody.querySelectorAll('.print-line'))
    ];

    const riseStages = [
      { delay: 80, y: '60%', tick: true },
      { delay: 170, y: '20%', tick: true },
      { delay: 260, y: '0%', tick: true }
    ];

    for (const stage of riseStages) {
      scheduleTimer(() => {
        if (runId !== printRunId) return;
        paperSheet.classList.remove('is-hidden-below');
        paperSheet.style.transform = `translateY(${stage.y})`;
        if (stage.tick) {
          window.TypewriterAudio.playPrintTick();
          pulseRandomKeycap();
        }
      }, stage.delay);
    }

    const remainingBudgetMs = 1550;
    const perLineDelay = Math.min(95, Math.max(45, Math.floor(remainingBudgetMs / Math.max(1, revealLines.length))));

    revealLines.forEach((lineEl, index) => {
      scheduleTimer(() => {
        if (runId !== printRunId) return;
        lineEl.classList.remove('is-pending-reveal');
        if (index % 2 === 0 || revealLines.length <= 8) {
          window.TypewriterAudio.playPrintTick();
          pulseRandomKeycap();
        }
      }, 310 + index * perLineDelay);
    });
  }

  async function setMode(nextMode, { resizeWindow = true } = {}) {
    const normalized = nextMode === 'list' ? 'list' : 'focused';
    currentMode = normalized;
    widgetRoot.classList.toggle('is-list-mode', normalized === 'list');
    updateStatusBar();

    if (resizeWindow) {
      await window.typewriterApi.setMode(normalized);
    }

    if (activeSession) {
      finishPrintRevealImmediately();
      renderPlanContent({ pendingReveal: false });
    }
  }

  async function loadSessionIntoView(session, { animatePrint = true, forceMode = null } = {}) {
    if (!session || !session.ok) {
      showIdleError(session?.error || "couldn't read this plan :(");
      return;
    }

    const isSamePlan = activeSession && activeSession.planPath === session.planPath;
    clearScheduledTimers();
    clearIdleError();
    clearConfetti();
    hideModals();
    hideUndoToast();
    if (!isSamePlan) {
      undoStack = [];
      focusedTaskIndex = null;
    }
    isFocusedTransition = false;

    activeSession = session;
    completionHandled = Boolean(session.alreadyCompletedOnLoad);

    idlePanel.hidden = true;
    quickAddBar.hidden = true;
    quickAddInput.value = '';
    paperCarriage.hidden = false;

    if (forceMode) {
      currentMode = forceMode === 'list' ? 'list' : 'focused';
      widgetRoot.classList.toggle('is-list-mode', currentMode === 'list');
      await window.typewriterApi.setMode(currentMode);
    }

    updateStatusBar();

    if (animatePrint) {
      startPrintReveal(session);
    } else {
      finishPrintRevealImmediately();
      renderPlanContent({ pendingReveal: false });
    }
  }

  async function resetToIdle() {
    clearScheduledTimers();
    printRunId += 1;
    hideModals();
    hideUndoToast();
    clearConfetti();
    undoStack = [];
    focusedTaskIndex = null;
    editingTaskIndex = null;
    isFocusedTransition = false;
    completionHandled = false;

    if (!paperCarriage.hidden) {
      paperSheet.style.transform = 'translateY(105%)';
      await new Promise((resolve) => setTimeout(resolve, 140));
    }

    activeSession = null;
    paperCarriage.hidden = true;
    paperBody.innerHTML = '';
    paperHeader.textContent = '';
    focusNavBar.hidden = true;
    paperAllDone.hidden = true;
    quickAddBar.hidden = true;
    quickAddInput.value = '';
    idlePanel.hidden = false;
    idlePlanInput.value = '';
    idlePrintBtn.hidden = true;
    clearIdleError();

    await setMode('focused', { resizeWindow: true });
    updateStatusBar();
    await refreshRecentPlans();
    idlePlanInput.focus();
  }

  async function handleFileImport(file) {
    if (!file) {
      showIdleError();
      return;
    }
    const filePath = window.typewriterApi.getPathForDroppedFile(file);
    if (filePath) {
      const result = await window.typewriterApi.importPlanFile(filePath);
      if (result && result.canceled) return;
      await loadSessionIntoView(result, { animatePrint: true });
      return;
    }

    try {
      const text = await file.text();
      const result = await window.typewriterApi.importPlanText(text);
      if (result && result.canceled) return;
      await loadSessionIntoView(result, { animatePrint: true });
    } catch {
      showIdleError();
    }
  }

  async function handleTextImport(rawText, { allowShorthand = false } = {}) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      showIdleError();
      return;
    }
    const result = await window.typewriterApi.importPlanText(rawText, { allowShorthand });
    if (result && result.canceled) return;
    await loadSessionIntoView(result, { animatePrint: true });
  }

  // Status Bar & Idle Controls
  modeToggleBtn.addEventListener('click', () => {
    if (isFocusedTransition || isModalOpen()) return;
    setMode(currentMode === 'focused' ? 'list' : 'focused');
  });

  muteToggleBtn.addEventListener('click', () => {
    window.typewriterApi.setMuted(!isMuted).catch(() => {});
  });

  if (statusGatoBtn) {
    statusGatoBtn.addEventListener('click', () => {
      if (isModalOpen()) return;
      window.TypewriterAudio.playPrintTick();
      window.typewriterApi.openGato().catch(() => {});
    });
  }

  focusPrevBtn.addEventListener('click', () => cycleFocusedTask(-1));
  focusNextBtn.addEventListener('click', () => cycleFocusedTask(1));
  undoToastBtn.addEventListener('click', () => {
    handleUndo().catch(() => {});
  });

  async function triggerOpenFileDialog() {
    const result = await window.typewriterApi.openPlanDialog();
    if (!result || result.canceled) {
      return;
    }
    await loadSessionIntoView(result, { animatePrint: true });
  }

  statusOpenBtn.addEventListener('click', () => {
    if (isModalOpen()) return;
    triggerOpenFileDialog().catch(() => {});
  });

  statusNewBtn.addEventListener('click', async () => {
    if (!activeSession || isFocusedTransition || isModalOpen()) return;
    window.TypewriterAudio.playPrintTick();
    await window.typewriterApi.abortPlan(activeSession.planPath, 'log');
    await resetToIdle();
  });

  idleOpenBtn.addEventListener('click', () => {
    triggerOpenFileDialog().catch(() => {});
  });

  idlePlanInput.addEventListener('input', () => {
    clearIdleError();
    idlePrintBtn.hidden = idlePlanInput.value.trim().length === 0;
  });

  idlePlanInput.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.key === 'Enter') {
      event.preventDefault();
      handleTextImport(idlePlanInput.value, { allowShorthand: true }).catch(() => showIdleError());
      return;
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
      pulseKeycapForKey(event.key);
      window.TypewriterAudio.playPrintTick();
    }
  });

  idlePrintBtn.addEventListener('click', () => {
    handleTextImport(idlePlanInput.value, { allowShorthand: true }).catch(() => showIdleError());
  });

  function populateQuickAddTargets() {
    quickAddTarget.innerHTML = '';
    const endOpt = document.createElement('option');
    endOpt.value = 'end';
    endOpt.textContent = 'end';
    quickAddTarget.appendChild(endOpt);

    const topOpt = document.createElement('option');
    topOpt.value = 'top';
    topOpt.textContent = 'top';
    quickAddTarget.appendChild(topOpt);

    if (activeSession && Array.isArray(activeSession.sections)) {
      for (const sec of activeSession.sections) {
        if (!sec.title || sec.index === null) continue;
        const secOpt = document.createElement('option');
        secOpt.value = `sec:${sec.index}`;
        secOpt.textContent = sec.title.slice(0, 14);
        quickAddTarget.appendChild(secOpt);
      }
    }
  }

  function openQuickAdd() {
    if (!activeSession || isModalOpen()) return;
    populateQuickAddTargets();
    quickAddBar.hidden = false;
    quickAddInput.value = '';
    quickAddInput.focus();
  }

  function closeQuickAdd() {
    quickAddBar.hidden = true;
    quickAddInput.value = '';
  }

  statusAddBtn.addEventListener('click', () => {
    if (!quickAddBar.hidden) {
      closeQuickAdd();
    } else {
      openQuickAdd();
    }
  });

  quickAddCancel.addEventListener('click', () => {
    closeQuickAdd();
  });

  quickAddInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeQuickAdd();
      return;
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
      pulseKeycapForKey(event.key);
      window.TypewriterAudio.playPrintTick();
    }
  });

  quickAddBar.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeSession) return;
    const text = quickAddInput.value.trim();
    if (!text) return;

    const targetVal = quickAddTarget.value;
    let options = { sectionIndex: null, position: 'end' };
    if (targetVal === 'top') {
      options = { sectionIndex: null, position: 'top' };
    } else if (targetVal.startsWith('sec:')) {
      options = { sectionIndex: Number(targetVal.slice(4)), position: 'end' };
    }

    const updated = await window.typewriterApi.appendTask(activeSession.planPath, text, options);
    if (!updated || !updated.ok) {
      window.typewriterApi.shakeWindow().catch(() => {});
      return;
    }

    activeSession = updated;
    completionHandled = false;
    window.TypewriterAudio.playPrintTick();
    closeQuickAdd();
    updateStatusBar();
    renderPlanContent({ pendingReveal: false, slideFocusedTask: currentMode === 'focused' });
  });

  // Clickable Circular Pixel Keys & Spacebar
  keycapEls.forEach((keyEl) => {
    keyEl.addEventListener('click', (event) => {
      event.stopPropagation();
      pulseKeycapEl(keyEl);
      window.TypewriterAudio.playPrintTick();

      const targetInput = !quickAddBar.hidden
        ? quickAddInput
        : !idlePanel.hidden
          ? idlePlanInput
          : null;
      if (!targetInput) {
        return;
      }

      const isSpace = keyEl.classList.contains('spacebar');
      let char = isSpace ? ' ' : keyEl.textContent.trim().toLowerCase();
      if (!isSpace && /^[a-z]$/.test(char)) {
        const pos = Number.isInteger(targetInput.selectionStart)
          ? targetInput.selectionStart
          : targetInput.value.length;
        const prevChar = pos > 0 ? targetInput.value[pos - 1] : '';
        if (pos === 0 || prevChar === '\n') {
          char = char.toUpperCase();
        }
      }
      insertTextIntoInput(targetInput, char);
    });
  });

  // Drag & Drop Import (idle state)
  let dragEnterDepth = 0;

  widgetRoot.addEventListener('dragenter', (event) => {
    if (activeSession || isModalOpen()) return;
    event.preventDefault();
    dragEnterDepth += 1;
    idlePanel.classList.add('is-drag-over');
  });

  widgetRoot.addEventListener('dragover', (event) => {
    if (activeSession || isModalOpen()) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    idlePanel.classList.add('is-drag-over');
  });

  widgetRoot.addEventListener('dragleave', () => {
    dragEnterDepth = Math.max(0, dragEnterDepth - 1);
    if (dragEnterDepth === 0) {
      idlePanel.classList.remove('is-drag-over');
    }
  });

  widgetRoot.addEventListener('drop', (event) => {
    dragEnterDepth = 0;
    idlePanel.classList.remove('is-drag-over');
    if (activeSession || isModalOpen()) {
      return;
    }
    event.preventDefault();

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      handleFileImport(files[0]).catch(() => showIdleError());
      return;
    }

    const plainText = event.dataTransfer?.getData('text/plain');
    if (plainText) {
      handleTextImport(plainText).catch(() => showIdleError());
      return;
    }

    showIdleError();
  });

  // Paste Import (Ctrl+V / Cmd+V when idle)
  window.addEventListener('paste', (event) => {
    if (activeSession || isModalOpen()) {
      return;
    }
    const target = event.target;
    if (target && target.closest('input, textarea')) {
      return;
    }
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain') || '';
    handleTextImport(text).catch(() => showIdleError());
  });

  // Completion Modal Actions
  saveNoteBtn.addEventListener('click', async () => {
    if (!activeSession) return;
    const note = sessionNoteInput.value;
    await window.typewriterApi.completePlan(activeSession.planPath, note);
    await resetToIdle();
  });

  skipNoteBtn.addEventListener('click', async () => {
    if (!activeSession) return;
    await window.typewriterApi.completePlan(activeSession.planPath, '');
    await resetToIdle();
  });

  // Abort Modal Actions (Ctrl+C)
  abortLogBtn.addEventListener('click', async () => {
    if (!activeSession) return;
    await window.typewriterApi.abortPlan(activeSession.planPath, 'log');
    await resetToIdle();
  });

  abortDiscardBtn.addEventListener('click', async () => {
    if (!activeSession) return;
    await window.typewriterApi.abortPlan(activeSession.planPath, 'discard');
    await resetToIdle();
  });

  abortCancelBtn.addEventListener('click', () => {
    modalAbort.hidden = true;
  });

  // Gato Busy Replace Modal Actions
  gatoBusyReplaceBtn.addEventListener('click', async () => {
    const req = pendingGatoRequest;
    pendingGatoRequest = null;
    modalGatoBusy.hidden = true;
    if (req) {
      await window.typewriterApi.focusTaskInGato({ ...req, replaceIfActive: true });
      window.TypewriterAudio.playPrintTick();
    }
  });

  gatoBusyCancelBtn.addEventListener('click', () => {
    pendingGatoRequest = null;
    modalGatoBusy.hidden = true;
  });

  // Gato Linked Pomodoro Done Modal Actions
  gatoDoneCheckBtn.addEventListener('click', async () => {
    const target = pendingGatoDoneTask;
    pendingGatoDoneTask = null;
    modalGatoDone.hidden = true;
    if (!target || !activeSession || activeSession.planPath !== target.planPath) {
      return;
    }
    const rowEl = paperBody.querySelector(`.task-row[data-task-index="${target.taskIndex}"]`);
    if (rowEl) {
      await handleTaskClick(target.taskIndex, rowEl);
      return;
    }
    const updated = await window.typewriterApi.toggleTask(target.planPath, target.taskIndex, true);
    if (updated && updated.ok) {
      activeSession = updated;
      window.TypewriterAudio.playCheck();
      updateStatusBar();
      renderPlanContent({ pendingReveal: false });
      if (activeSession.allDone && !completionHandled) {
        triggerCompletionCelebration();
      }
    }
  });

  gatoDoneKeepBtn.addEventListener('click', () => {
    pendingGatoDoneTask = null;
    modalGatoDone.hidden = true;
  });

  function closeEarlyFinishPromptAndContinue() {
    modalGatoEarly.hidden = true;
    if (activeSession && activeSession.allDone && !completionHandled) {
      triggerCompletionCelebration();
    }
  }

  gatoEarlyLogBtn.addEventListener('click', async () => {
    await window.typewriterApi.endGatoEarly('log').catch(() => {});
    closeEarlyFinishPromptAndContinue();
  });

  gatoEarlyStopBtn.addEventListener('click', async () => {
    await window.typewriterApi.endGatoEarly('discard').catch(() => {});
    closeEarlyFinishPromptAndContinue();
  });

  gatoEarlyKeepBtn.addEventListener('click', () => {
    closeEarlyFinishPromptAndContinue();
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const insideInput = Boolean(target && target.closest('input, textarea, select'));

    if (
      activeSession &&
      !isModalOpen() &&
      !insideInput &&
      event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'c'
    ) {
      event.preventDefault();
      modalAbort.hidden = false;
      syncMousePassThrough(true);
      abortLogBtn.focus();
      return;
    }

    if (
      activeSession &&
      !isModalOpen() &&
      !insideInput &&
      event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'z'
    ) {
      event.preventDefault();
      handleUndo().catch(() => {});
      return;
    }

    if (event.key === 'Escape') {
      if (!modalAbort.hidden) {
        event.preventDefault();
        modalAbort.hidden = true;
        return;
      }
      if (!modalShortcut.hidden) {
        event.preventDefault();
        modalShortcut.hidden = true;
        return;
      }
      if (!modalGatoBusy.hidden) {
        event.preventDefault();
        pendingGatoRequest = null;
        modalGatoBusy.hidden = true;
        return;
      }
      if (!modalGatoDone.hidden) {
        event.preventDefault();
        pendingGatoDoneTask = null;
        modalGatoDone.hidden = true;
        return;
      }
      if (!modalGatoEarly.hidden) {
        event.preventDefault();
        closeEarlyFinishPromptAndContinue();
        return;
      }
    }

    if (!activeSession || isModalOpen() || insideInput || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const lower = event.key.toLowerCase();
    if (event.key === 'Tab') {
      event.preventDefault();
      if (!isFocusedTransition) {
        setMode(currentMode === 'focused' ? 'list' : 'focused');
      }
      return;
    }

    if (event.key === 'ArrowDown' && currentMode === 'focused') {
      event.preventDefault();
      cycleFocusedTask(1);
      return;
    }

    if (event.key === 'ArrowUp' && currentMode === 'focused') {
      event.preventDefault();
      cycleFocusedTask(-1);
      return;
    }

    if (lower === 'f' && currentMode === 'focused') {
      event.preventDefault();
      const focusedTask = getFocusedTask(activeSession);
      if (focusedTask) {
        sendTaskToGato(focusedTask, { autoStart: event.shiftKey }).catch(() => {});
      }
      return;
    }

    if (lower === 'n') {
      event.preventDefault();
      openQuickAdd();
      return;
    }

    if (lower === 'm') {
      event.preventDefault();
      window.typewriterApi.setMuted(!isMuted).catch(() => {});
      return;
    }

    if ((event.key === ' ' || event.key === 'Enter') && currentMode === 'focused') {
      event.preventDefault();
      const focusedTask = getFocusedTask(activeSession);
      if (focusedTask) {
        const rowEl = paperBody.querySelector(`.task-row[data-task-index="${focusedTask.index}"]`);
        if (rowEl) {
          handleTaskClick(focusedTask.index, rowEl);
        }
      }
    }
  });

  // Hide/Show Shortcut Recorder Modal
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
      return { error: 'Include Ctrl or Alt so it works globally.' };
    }
    return { accelerator: [...mods, keyName].join('+') };
  }

  shortcutCaptureInput.addEventListener('keydown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const parsed = acceleratorFromKeyEvent(event);
    if (!parsed) return;
    if (parsed.error) {
      shortcutError.textContent = parsed.error;
      shortcutError.hidden = false;
      return;
    }
    shortcutError.hidden = true;
    draftShortcut = parsed.accelerator;
    shortcutCaptureInput.value = draftShortcut;
  });

  shortcutSaveBtn.addEventListener('click', async () => {
    const res = await window.typewriterApi.setToggleShortcut(draftShortcut);
    if (!res || !res.ok) {
      shortcutError.textContent = res?.error || 'Could not register shortcut.';
      shortcutError.hidden = false;
      return;
    }
    currentShortcut = res.toggleShortcut;
    modalShortcut.hidden = true;
  });

  shortcutCancelBtn.addEventListener('click', () => {
    modalShortcut.hidden = true;
  });

  function selectThemeFromOrb(btnEl) {
    const nextTheme = btnEl?.dataset?.orbTheme;
    if (!nextTheme) return;

    btnEl.classList.add('is-burst');
    scheduleTimer(() => btnEl.classList.remove('is-burst'), 180);
    window.TypewriterAudio.playPrintTick();
    window.typewriterApi.setTheme(nextTheme).catch(() => {});
  }

  if (themeOrbLeftBtn) {
    themeOrbLeftBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectThemeFromOrb(themeOrbLeftBtn);
    });
  }
  if (themeOrbRightBtn) {
    themeOrbRightBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectThemeFromOrb(themeOrbRightBtn);
    });
  }

  // Custom Window Pointer Drag on Noninteractive Typewriter Surfaces
  function isNonDraggableTarget(target) {
    return Boolean(
      target &&
        target.closest(
          '.status-text-btn, .status-icon-btn, .idle-open-btn, .idle-textarea, .recent-plan-item, .recent-plans-list, .quick-add-bar, .quick-add-target, .keycap, .spacebar, .theme-orb-btn, .task-row, .task-drag-handle, .task-action-btn, .task-inline-input, .focus-nav-btn, .undo-toast-btn, .paper-body, .modal-box, input, textarea, select, a'
        )
    );
  }

  let activeDragPointerId = null;

  widgetRoot.addEventListener('pointerdown', (event) => {
    if (
      event.button !== 0 ||
      !event.target?.closest('#typewriter-machine') ||
      isNonDraggableTarget(event.target) ||
      isModalOpen()
    ) {
      return;
    }
    activeDragPointerId = event.pointerId;
    isDragging = true;
    syncMousePassThrough(true);
    widgetRoot.classList.add('is-dragging');
    try {
      widgetRoot.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable.
    }
    window.typewriterApi.startDrag();
  });

  window.addEventListener('mousemove', (event) => {
    syncMousePassThrough(shouldCaptureMouseAtTarget(event.target));
  });

  window.addEventListener('mouseleave', () => {
    if (!isDragging && !isModalOpen()) {
      syncMousePassThrough(false);
    }
  });

  function stopPointerDrag(event) {
    if (!isDragging || (event && event.pointerId !== activeDragPointerId)) {
      return;
    }
    isDragging = false;
    activeDragPointerId = null;
    widgetRoot.classList.remove('is-dragging');
    window.typewriterApi.endDrag();
  }

  widgetRoot.addEventListener('pointerup', stopPointerDrag);
  widgetRoot.addEventListener('pointercancel', stopPointerDrag);

  widgetRoot.addEventListener('contextmenu', (event) => {
    const target = event.target;
    if (target && target.closest('textarea, input')) {
      return;
    }
    event.preventDefault();
    window.typewriterApi.showContextMenu();
  });

  // Main Process Sync Subscriptions
  window.typewriterApi.onConfigUpdated((cfg) => {
    if (!cfg) return;
    applyTheme(cfg.theme);
    applyMuted(cfg.muted);
    if (cfg.toggleShortcut) {
      currentShortcut = cfg.toggleShortcut;
    }
    if (!activeSession) {
      refreshRecentPlans().catch(() => {});
    }
  });

  window.typewriterApi.onOpenShortcutModal(() => {
    draftShortcut = currentShortcut;
    shortcutCaptureInput.value = currentShortcut;
    shortcutError.hidden = true;
    modalShortcut.hidden = false;
    syncMousePassThrough(true);
    shortcutCaptureInput.focus();
  });

  window.typewriterApi.onPlanLoaded((session) => {
    loadSessionIntoView(session, { animatePrint: true }).catch(() => {});
  });

  window.typewriterApi.onPlanReloaded((session) => {
    if (!session || !session.ok) {
      return;
    }
    loadSessionIntoView(session, { animatePrint: false }).catch(() => {});
  });

  window.typewriterApi.onStartNewPlan(async () => {
    if (!activeSession || isModalOpen()) return;
    window.TypewriterAudio.playPrintTick();
    await window.typewriterApi.abortPlan(activeSession.planPath, 'log');
    await resetToIdle();
  });

  window.typewriterApi.onGatoStatus((status) => {
    gatoStatus = status || { connected: false, snapshot: null };
    updateLiveGatoBadgesInPlace();
  });

  window.typewriterApi.onGatoSessionCompleted((payload) => {
    if (!payload) return;
    const updated = payload.updatedSession;
    if (updated && updated.ok && activeSession && updated.planPath === activeSession.planPath) {
      activeSession = updated;
      updateStatusBar();
      if (editingTaskIndex === null) {
        renderPlanContent({ pendingReveal: false });
      }
    }

    const linked = payload.linkedTask;
    if (
      linked &&
      activeSession &&
      activeSession.planPath === linked.planPath &&
      !isModalOpen()
    ) {
      const targetTask = activeSession.tasks[linked.taskIndex];
      if (targetTask && !targetTask.done) {
        pendingGatoDoneTask = {
          planPath: linked.planPath,
          taskIndex: linked.taskIndex,
          text: targetTask.text
        };
        gatoDoneText.textContent = `gatodoro finished a pomodoro on "${targetTask.text}" — check it off?`;
        modalGatoDone.hidden = false;
        syncMousePassThrough(true);
        gatoDoneCheckBtn.focus();
      }
    }
  });

  window.typewriterApi.onSmokeState(async ({ session, mode, modal }) => {
    await loadSessionIntoView(session, { animatePrint: false, forceMode: mode || 'focused' });
    if (modal === 'complete') {
      modalComplete.hidden = false;
    } else if (modal === 'abort') {
      modalAbort.hidden = false;
    }
  });

  // Startup Hydration
  async function init() {
    try {
      const cfg = await window.typewriterApi.getConfig();
      applyTheme(cfg?.theme);
      applyMuted(cfg?.muted);
      if (cfg?.toggleShortcut) {
        currentShortcut = cfg.toggleShortcut;
      }
    } catch {
      applyTheme('ginger');
      applyMuted(false);
    }

    updateStatusBar();

    try {
      const restored = await window.typewriterApi.restoreActivePlan();
      if (restored && restored.ok && !activeSession) {
        if (restored.alreadyCompletedOnLoad) {
          paperCompliment.textContent = pickCompliment();
        }
        await loadSessionIntoView(restored, { animatePrint: false });
      } else {
        await refreshRecentPlans();
      }
    } catch {
      await refreshRecentPlans();
    }

    window.typewriterApi
      .getGatoStatus()
      .then((status) => {
        if (status && status.ok) {
          gatoStatus = { connected: true, snapshot: status.snapshot };
          updateLiveGatoBadgesInPlace();
        }
      })
      .catch(() => {});

    syncMousePassThrough(false);
  }

  init();
})();
