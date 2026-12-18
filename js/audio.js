// Carillon doux synthétisé via Web Audio API (100% hors-ligne)
let ctx = null;

function ensureContext() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume();
  }
  return ctx;
}

export function playChime(type = 'focus') {
  const audioCtx = ensureContext();
  if (!audioCtx) return;

  const notes = type === 'focus' ? [523.25, 659.25, 783.99] : [659.25, 523.25];
  const now = audioCtx.currentTime;

  notes.forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.16);

    gain.gain.setValueAtTime(0.001, now + i * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.7);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now + i * 0.16);
    osc.stop(now + i * 0.16 + 0.75);
  });
}
