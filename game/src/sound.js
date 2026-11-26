// Original sounds, synthesised live with WebAudio — no audio files, no
// network. A low engine hum that follows the throttle, a bright chime for a
// ring, a little fanfare for landing, a dull thud for a crash. Audio starts
// only after the player's first gesture, as browsers require.

export function createSound() {
  let context = null;
  let engine = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engine = context.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engine.start();
      return true;
    } catch {
      return false;
    }
  }

  function note(frequency, start, duration, type, volume) {
    if (!context || muted) return;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  return {
    /** Call from any user gesture: starts the engine hum. */
    unlock() {
      if (ensure() && context.state === 'suspended') void context.resume();
    },
    /** Every frame: the hum follows the throttle and speed. */
    engine(throttle, speed, flying) {
      if (!context || muted) return;
      const target = flying ? 0.045 + throttle * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.1);
      engine.frequency.setTargetAtTime(48 + throttle * 46 + speed * 0.12, context.currentTime, 0.1);
    },
    ring() {
      if (!ensure() || muted) return;
      const t = context.currentTime;
      note(880, t, 0.35, 'sine', 0.22);
      note(1318, t + 0.09, 0.45, 'sine', 0.18);
    },
    land() {
      if (!ensure() || muted) return;
      const t = context.currentTime;
      [523, 659, 784, 1046].forEach((freq, i) => note(freq, t + i * 0.11, 0.5, 'triangle', 0.2));
    },
    crash() {
      if (!ensure() || muted) return;
      const t = context.currentTime;
      note(70, t, 0.5, 'sawtooth', 0.3);
      note(48, t + 0.05, 0.6, 'sine', 0.3);
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
  };
}
