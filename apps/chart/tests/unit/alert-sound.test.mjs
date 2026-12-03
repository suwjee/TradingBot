import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { ALERT_TONES, createAlertSound } from "../../src/features/alerts/sound.js";

test("price alert tones are distinct and indefinite playback stops on explicit dismissal", async () => {
  const signals = [];
  const stops = [];
  const sources = [];
  const sound = createAlertSound({
    AudioContext: class {
      state = "running";
      currentTime = 0;
      sampleRate = 8_000;
      destination = {};
      createBuffer(_channels, length) {
        const samples = new Float32Array(length);
        signals.push(samples);
        return { sampleRate: this.sampleRate, getChannelData: () => samples };
      }
      createBufferSource() {
        const source = {
          stops: [], connect() {}, disconnect() {}, start() {},
          stop(time) { stops.push(time); this.stops.push(time); },
        };
        sources.push(source);
        return source;
      }
      createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
    },
  }, () => {});

  assert.ok(await sound.prepare());
  for (const tone of Object.keys(ALERT_TONES)) {
    assert.ok(sound.play(3, { tone }));
    assert.equal(stops.at(-1), 3);
    sound.stop();
  }
  const unique = new Set(signals.map(signal => createHash("sha256").update(Buffer.from(signal.buffer)).digest("hex")));
  assert.equal(unique.size, 5);
  stops.length = 0;
  assert.ok(sound.play(Infinity, { tone: "beacon" }));
  assert.ok(sound.play(4, { tone: "pulse" }));
  assert.deepEqual(stops, []);
  assert.ok(sound.isPlaying());
  sound.stop();
  assert.deepEqual(stops, [undefined]);
  assert.ok(!sound.isPlaying());

  const first = sound.playVoice(Infinity, { tone: "chime" });
  const second = sound.playVoice(Infinity, { tone: "pulse" });
  first.stop();
  assert.deepEqual(sources.at(-2).stops, [undefined]);
  assert.deepEqual(sources.at(-1).stops, []);
  second.stop();
  assert.deepEqual(sources.at(-1).stops, [undefined]);
});
