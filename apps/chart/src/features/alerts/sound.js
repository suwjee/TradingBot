const toneDefinitions = {
  chime: { period: .75, notes: [660, 880] },
  pulse: { period: .75, notes: [520, 520] },
  ascent: { period: .96, notes: [392, 523.25, 659.25] },
  beacon: { period: .9, notes: [988, 784, 988] },
  softbell: { period: 1.15, notes: [587.33, 440] },
};

export const ALERT_TONES = Object.freeze({
  chime: "Chime", pulse: "Pulse", ascent: "Ascent", beacon: "Beacon", softbell: "Soft bell",
});

export function createAlertSound(window, onChange) {
  let context;
  const buffers = new Map();
  let playing;

  function stop() {
    playing?.stop();
    playing = null;
    onChange();
  }

  async function prepare() {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return false;
      context = new Audio();
    }
    if (context.state !== "running") await context.resume();
    return context.state === "running";
  }

  function playVoice(seconds, { volume = 1, tone = "chime" } = {}, onEnd) {
    if (context?.state !== "running" || !(seconds > 0) || typeof seconds !== "number") return null;
    if (!Object.hasOwn(toneDefinitions, tone)) tone = "chime";
    const now = context.currentTime;
    let buffer = buffers.get(tone);
    if (!buffer) {
      const { period, notes } = toneDefinitions[tone];
      buffer = context.createBuffer(1, Math.round(context.sampleRate * period), context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) {
        const time = index / buffer.sampleRate;
        const note = Math.floor(time / .18);
        const phase = time - note * .18;
        const envelope = Math.max(0, Math.min(1, phase / 0.015, (0.14 - phase) / 0.04));
        samples[index] = note < notes.length ? 0.16 * envelope * Math.sin(2 * Math.PI * phase * notes[note]) : 0;
      }
      buffers.set(tone, buffer);
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.connect(gain);
    gain.connect(context.destination);
    let ended = false;
    const voice = {
      end: now + seconds, volume, tone,
      stop() { if (!ended) source.stop(); },
      extend(end) {
        source.stop(end);
        voice.end = end;
      },
    };
    source.onended = () => {
      ended = true;
      source.disconnect();
      gain.disconnect();
      onEnd?.(voice);
    };
    source.start(now);
    if (Number.isFinite(voice.end)) source.stop(voice.end);
    return voice;
  }

  function play(seconds, { volume = 1, tone = "chime" } = {}) {
    if (context?.state !== "running" || !(seconds > 0) || typeof seconds !== "number") return false;
    const end = context.currentTime + seconds;
    if (playing?.end === Infinity) return true;
    if (Number.isFinite(end) && playing && playing.end > context.currentTime && playing.volume === volume && playing.tone === tone) {
      if (end > playing.end) playing.extend(end);
      return true;
    }
    if (playing) stop();
    playing = playVoice(seconds, { volume, tone }, voice => {
      if (playing !== voice) return;
      playing = null;
      onChange();
    });
    onChange();
    return Boolean(playing);
  }

  return { prepare, play, playVoice, stop, isPlaying: () => Boolean(playing) };
}
