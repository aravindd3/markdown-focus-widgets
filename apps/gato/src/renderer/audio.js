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

  function playSquareBeep(freq = 880, durationSec = 0.14) {
    if (isMuted) {
      return;
    }
    const ctx = ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.01);
    gain.gain.setValueAtTime(0.09, now + durationSec - 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  function startAlarm(maxDurationMs = 30000) {
    stopAlarm();
    playSquareBeep(880, 0.14);
    beepInterval = setInterval(() => {
      playSquareBeep(880, 0.14);
    }, 500);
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
    setMuted,
    startAlarm,
    stopAlarm
  };
})(window);
