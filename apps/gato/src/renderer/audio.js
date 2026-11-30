(function (root) {
  let audioCtx = null;
  let beepInterval = null;
  let autoStopTimer = null;
  let isMuted = false;

  function ensureContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq = 880, durationSec = 0.14, { type = 'square', volume = 0.09, delaySec = 0 } = {}) {
    if (isMuted) {
      return;
    }
    const ctx = ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.setValueAtTime(volume, now + Math.max(0.02, durationSec - 0.02));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  function playBreakChime() {
    playTone(523.25, 0.14, { type: 'triangle', volume: 0.08, delaySec: 0 });
    playTone(659.25, 0.2, { type: 'triangle', volume: 0.08, delaySec: 0.16 });
  }

  function playUiTick(freq = 1200) {
    playTone(freq, 0.024, { type: 'triangle', volume: 0.025, delaySec: 0 });
  }

  function startAlarm(maxDurationMs = 30000, { mode = 'focus' } = {}) {
    stopAlarm();
    if (mode === 'break') {
      playBreakChime();
      beepInterval = setInterval(() => {
        playBreakChime();
      }, 1400);
    } else {
      playTone(880, 0.14);
      beepInterval = setInterval(() => {
        playTone(880, 0.14);
      }, 500);
    }
    if (Number.isFinite(maxDurationMs) && maxDurationMs > 0) {
      autoStopTimer = setTimeout(() => {
        stopAlarm();
      }, maxDurationMs);
    }
  }

  function stopAlarm() {
    if (beepInterval) {
      clearInterval(beepInterval);
      beepInterval = null;
    }
    if (autoStopTimer) {
      clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
  }

  function setMuted(muted) {
    isMuted = Boolean(muted);
  }

  root.GatoAudio = {
    playBreakChime,
    playUiTick,
    setMuted,
    startAlarm,
    stopAlarm
  };
})(window);
