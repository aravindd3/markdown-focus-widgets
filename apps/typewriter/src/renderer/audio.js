(function (root) {
  let audioCtx = null;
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

  function playTone(freq, delaySec, durationSec, peakGain = 0.06) {
    if (isMuted) {
      return;
    }
    const ctx = ensureContext();
    if (!ctx) {
      return;
    }

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.008);
    gain.gain.setValueAtTime(peakGain, Math.max(start + 0.009, start + durationSec - 0.015));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec);
  }

  function playPrintTick() {
    const freq = 600 + Math.floor(Math.random() * 201);
    playTone(freq, 0, 0.032, 0.045);
  }

  function playCheck() {
    playTone(880, 0, 0.065, 0.065);
    playTone(1100, 0.07, 0.095, 0.07);
  }

  function playUncheck() {
    playTone(440, 0, 0.08, 0.055);
  }

  function playCompletion() {
    const notes = [880, 1100, 1320, 1760];
    notes.forEach((freq, idx) => {
      playTone(freq, idx * 0.095, 0.12, 0.075);
    });
  }

  function setMuted(muted) {
    isMuted = Boolean(muted);
  }

  root.TypewriterAudio = {
    playCheck,
    playCompletion,
    playPrintTick,
    playUncheck,
    setMuted
  };
})(window);
