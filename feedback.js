import { renderFoley } from "./kernels.js";
let bank, master;
let context, noise;
export function enableAudio() {
  if (!globalThis.AudioContext) return;
  if (!context) {
    context = new AudioContext();
    const showAudioGate = () => {
      const hint = document.getElementById("sound");
      if (hint) hint.hidden = context.state !== "suspended";
    };
    context.onstatechange = showAudioGate;
    showAudioGate();
  }
  if (context.state === "suspended") context.resume().catch(() => {});
  if (noise) return;
  master = context.createDynamicsCompressor();
  master.threshold.value = -10;
  master.ratio.value = 5;
  master.connect(context.destination);
  bank = {
    step: renderFoley(context, .19, .39, .32, 132, 17),
    landing: renderFoley(context, .37, .61, .56, 99, 35),
    cloth: renderFoley(context, .41, .18, .045, 72, 71),
    magic: renderFoley(context, .74, .12, .24, 574, 323),
    armor: renderFoley(context, .16, .82, .19, 1321, 474),
  };
  noise = context.createBuffer(
    1,
    Math.ceil(context.sampleRate * .23),
    context.sampleRate,
  );
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}
// Pan each local player's cues toward their half of the screen.
function bus(pan) {
  if (!pan) return master;
  const node = context.createStereoPanner();
  node.pan.value = pan;
  node.connect(master);
  return node;
}
function cue(name, gain, rate, pan) {
  if (!bank || context.state !== "running" || document.hidden) return;
  const source = context.createBufferSource();
  source.buffer = bank[name];
  source.playbackRate.value = rate;
  const volume = context.createGain();
  volume.gain.value = gain;
  source.connect(volume).connect(bus(pan));
  source.start();
}
function sound(kind, weight, pan) {
  if (!context || context.state !== "running" || document.hidden) return;
  const now = context.currentTime, output = bus(pan);
  const metal = kind === "block" || kind === "parry" || weight === "counter";
  const heavy = ["heavy", "counter", "kill", "break", "parry"].includes(weight);
  // Layer the edge transient, body resonance and delayed debris with
  // independent envelopes. One event per contact even on repeated snapshots.
  function envelope(node, volume, start, duration) {
    const g = context.createGain(), t = now + start;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + .003);
    g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    node.connect(g).connect(output);
  }
  function grit(from, to, volume, start, duration) {
    const src = context.createBufferSource(), f = context.createBiquadFilter();
    src.buffer = noise;
    f.type = "bandpass";
    f.Q.value = .81;
    f.frequency.setValueAtTime(from, now + start);
    f.frequency.exponentialRampToValueAtTime(to, now + start + duration);
    src.connect(f);
    envelope(f, volume, start, duration);
    src.start(now + start);
  }
  function ring(from, to, volume, start, duration) {
    const src = context.createOscillator();
    src.frequency.setValueAtTime(from, now + start);
    src.frequency.exponentialRampToValueAtTime(
      to,
      now + start + duration * .74,
    );
    envelope(src, volume, start, duration);
    src.start(now + start);
    src.stop(now + start + duration);
  }
  if (kind === "swing") {
    grit(heavy ? 480 : 950, 160, .135, 0, .19);
    grit(2700, 570, .07, .047, .12);
    return;
  }
  grit(5200, 670, .32, 0, .105);
  grit(750, 130, heavy ? .49 : .29, .013, .21);
  ring(
    heavy ? 132 : 183,
    heavy ? 35 : 54,
    heavy ? .26 : .17,
    0,
    heavy ? .38 : .19,
  );
  ring(260, 71, .084, .006, .125);
  if (metal) {
    for (const hz of [820, 1510, 2590]) {
      ring(hz, hz * .96, .046, 0, kind === "block" ? .25 : .54);
    }
  } else ring(1080, 655, .038, 0, .091);
  if (heavy) {
    grit(2000, 430, .14, .079, .21);
    ring(83, 38, .133, .066, .34);
  }
}
export function feedback() {
  const hits = [0, 0], swings = [0, 0];
  const previous = [{}, {}];
  return (h, id, pad, pan = 0) => {
    const last = previous[id];
    if (h.chime && h.chime !== last.chime) {
      cue("magic", .26, 1.62, pan);
      last.chime = h.chime;
    }
    if (h.steps && h.steps !== last.steps) {
      const pitch = h.steps % 2 ? .91 : 1.08;
      cue("step", h.sprinting ? .34 : .21, pitch, pan);
      if (!id) cue("armor", .062, pitch, pan);
    }
    if (h.landings && h.landings !== last.landings) {
      cue("landing", .43, .93, pan);
    }
    if (h.height && !last.height) cue("cloth", .26, 1.3, pan);
    if (h.evade && !last.evade) cue("cloth", .47, .92, pan);
    if (h.pulse && !last.pulse) cue("magic", .49, .54, pan);
    if (h.guard && !last.guard) cue("armor", .19, .76, pan);
    for (
      const key of ["steps", "landings", "height", "evade", "pulse", "guard"]
    ) last[key] = h[key];
    if (h.serialAttack !== swings[id]) {
      swings[id] = h.serialAttack;
      if (id) cue("magic", .38, h.combo === 3 ? .77 : 1.16, pan);
      else sound("swing", h.combo === 3 ? "heavy" : "light", pan);
    }
    if (hits[id] === h.serial) return;
    hits[id] = h.serial;
    if (!h.impact) return;
    sound(h.effect, h.weight, pan);
    const heavy = ["heavy", "kill", "counter", "parry", "break"].includes(
      h.weight,
    );
    const actuator = pad?.vibrationActuator;
    if (actuator?.playEffect) {
      try {
        actuator.playEffect("dual-rumble", {
          duration: heavy ? 136 : 54,
          strongMagnitude: heavy ? .91 : h.effect === "hurt" ? .66 : .32,
          weakMagnitude: .48,
        }).catch(() => {});
      } catch { /* optional hardware */ }
    }
  };
}
