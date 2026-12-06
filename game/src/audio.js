// Small synthesised sounds, made with the Web Audio API and nothing else: no audio files,
// no network. A scan answers with a rising blip, a salvage lands with a two-note chime, and
// a discovery gets a short arpeggio. Sound starts only after the first user gesture.

export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context === null) {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context = new AudioContext();
      } catch {
        context = null;
      }
    }
    if (context && context.state === 'suspended') context.resume();
    return context;
  }

  function tone(freq, at, dur, type, gainValue) {
    const ctx = ensure();
    if (ctx === null || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + at);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
    gain.gain.exponentialRampToValueAtTime(gainValue, ctx.currentTime + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + dur + 0.05);
  }

  return {
    /** Call from a user gesture so the browser lets audio start. */
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    scan() {
      tone(620, 0, 0.12, 'sine', 0.08);
      tone(930, 0.09, 0.16, 'sine', 0.08);
    },
    salvage() {
      tone(392, 0, 0.14, 'triangle', 0.1);
      tone(587, 0.12, 0.22, 'triangle', 0.1);
    },
    discovery() {
      tone(523, 0, 0.12, 'sine', 0.09);
      tone(659, 0.1, 0.12, 'sine', 0.09);
      tone(784, 0.2, 0.24, 'sine', 0.09);
    },
    warning() {
      tone(220, 0, 0.18, 'sawtooth', 0.05);
      tone(185, 0.16, 0.22, 'sawtooth', 0.05);
    },
  };
}
