import { openSlot, pack, restore } from "./saves.js";
import { chests, people } from "./adventure.js";
import { visibleState } from "./rooms.js";
import { coast, elevation, population, range, sites } from "./world.js";
import {
  bindTrackpad,
  center,
  freshView,
  lock,
  look,
  updateView,
} from "./camera.js";
import { Buttons } from "./controller.js";
import { stick } from "./input.js";

import { advance, length, locate, race, track } from "./physics.js";
import { input, Pads, roomCode } from "./input.js";
import { handle } from "./server.js";
function check(value) {
  if (!value) throw Error("check failed");
}
Deno.test("gamepad slots survive holes and unplugging", () => {
  const pad = (index, v) => ({
    connected: true,
    index,
    axes: [v],
    buttons: [{ value: v > 0 ? 1 : 0 }],
  });
  const pads = new Pads(), a = pad(1, -1), b = pad(3, 1);
  const [one, two] = pads.read([null, a, null, b]);
  const keys = new Set();
  check(input(one, keys)[0] === -1 && input(two, keys)[1] === 1);
  check(pads.read([null, null, null, b])[1] === b);
  check(pads.read([pad(0, 1), null, null, b])[1] === b);
});
Deno.test("60 and 120 Hz produce identical trajectories and independent controls", () => {
  function run(hz) {
    const s = race();
    for (let f = 0; f < 6 * hz; f++) {
      advance(s, [[0, 1, 0, 0], [.3, .5, 0, 0]], 1 / hz);
    }
    return s.cars;
  }
  const result = run(60);
  check(JSON.stringify(result) === JSON.stringify(run(120)));
  check(result[0].z < -40 && result[1].x !== result[0].x);
});
Deno.test("closed course coordinates, laps and finish", () => {
  for (let d = 0; d < length; d++) {
    check(Math.abs(locate(...track(d))[0] - d) < 1e-6);
  }
  const s = race();
  for (let frame = 0; frame < 120 * 130 && !s.cars[0].finish; frame++) {
    const c = s.cars[0], [x, z] = track(c.d + 11);
    const diff = Math.atan2(x - c.x, c.z - z) - c.yaw;
    advance(s, [[Math.max(-1, Math.min(1, Math.sin(diff) * 4)), .43, 0, 0], [
      0,
      0,
      0,
      0,
    ]], 1 / 120);
  }
  check(s.cars[0].finish > 0 && s.cars[1].finish === 0);
});
Deno.test("room creation, exclusive second seat, input replication and disconnect", async () => {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    handle,
  );
  const sockets = [];
  function open(code = "", mode = "rpg") {
    const ws = new WebSocket(
      "ws://127.0.0.1:" + server.addr.port + "/socket?room=" + code + "&mode=" +
        mode,
    );
    sockets.push(ws);
    return ws;
  }
  function wait(ws, test = () => true) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("no message")), 2500);
      function receive(e) {
        const data = JSON.parse(e.data);
        if (test(data)) {
          clearTimeout(timeout);
          ws.removeEventListener("message", receive);
          resolve(data);
        }
      }
      ws.addEventListener("message", receive);
    });
  }
  try {
    const a = open(), { code } = await wait(a), b = open(code, "race");
    check((await wait(b)).seat === 1);
    check((await wait(open(code))).error);
    const response = wait(a, (m) => m.inputs?.[1][1] === 1);
    b.send("[0,1,0,0]");
    check((await response).inputs[0][1] === 0);
    const joined = wait(a, (m) => m.state?.quest.heroes[1].z < 3);
    b.send("[0,0,0,0,1,-1,0,0]");
    const snapshot = await joined;
    check(
      snapshot.state.mode === "rpg" && snapshot.state.quest.heroes[0].active &&
        snapshot.state.quest.heroes[1].z < 3,
    );
    const back = wait(b, (m) => m.inputs?.[1][4] === 0);
    b.send("[0,1,0,0,0,0,0,0]");
    check((await back).state.quest.heroes[1].active);
    const airborne = wait(a, (m) => m.state?.quest.heroes[1].height > 0);
    b.send("[1,1,1,0,0,0,0,0,0,0,0,1,0]");
    check((await airborne).state.quest.heroes[1].sprinting);
    const left = wait(a, (m) => m.error);
    b.close();
    await left;
    const campaign = race("rpg");
    ticks(campaign, 1, use);
    positionAt(campaign.quest.heroes[1], chests[0]);
    const host = open("", "rpg&resume=1");
    const ready = wait(host);
    host.onopen = () => host.send(JSON.stringify(pack(campaign.quest)));
    const resumed = await ready;
    const guest = open(resumed.code);
    await wait(guest);
    const reward = wait(host, (m) => m.state?.quest.opened === 1);
    guest.send(JSON.stringify(use));
    const shared = (await reward).state.quest;
    check(shared.jobs[0] === 1 && shared.heroes.every((h) => h.gear[0] === 1));
    const fake = open("", "rpg&resume=1");
    fake.onopen = () => fake.send('{"version":999}');
    check((await wait(fake)).error.includes("存档无效"));
  } finally {
    for (const s of sockets) s.close();
    await server.shutdown();
  }
});
const walking = [0, 0, 0, 0, 0, 0, 0, 0, 0], gas = [0, 1, 0, 0, 0, 0, 0, 0];
function ticks(s, frames, p1, p2 = walking) {
  for (let i = 0; i < frames; i++) advance(s, [p1, p2], 1 / 120);
}
Deno.test("mode locked at start, controls never change mode and RPG runs equally at 60/120", () => {
  function run(hz) {
    const s = race("rpg", [0]);
    for (let f = 0; f < hz * 5; f++) {
      advance(s, [f % 2 ? walking : gas, walking], 1 / hz);
    }
    check(
      s.cars[0].progress === 0 && s.quest.heroes[0].active &&
        !s.quest.heroes[1].active,
    );
    return JSON.stringify(s.quest);
  }
  check(run(60) === run(120));
  const s = race();
  ticks(s, 600, [0, 1, 0, 0, 1, 0, 0, 0, 0]);
  check(
    s.mode === "race" && !s.quest.heroes[0].active && s.quest.time === 0 &&
      s.cars[0].progress > 0,
  );
});
function duel() {
  const s = race("rpg", [0]), q = s.quest, h = q.heroes[0];
  ticks(s, 1, walking);
  q.foes.length = 1;
  const e = q.foes[0];
  h.z = -42;
  Object.assign(e, {
    x: h.x,
    z: h.z - 1.95,
    wind: 0,
    wait: 80,
    hp: 500,
    max: 500,
  });
  return { s, h, e };
}
const block = [0, 0, 0, 0, 1, 0, 0, 0, 0], attack = [0, 0, 0, 1, 0, 0, 0, 0, 0];
Deno.test("parry window, normal block, back hit and guard break", () => {
  for (const outcome of ["parry", "block", "hurt", "break"]) {
    const { s, h, e } = duel();
    e.wind = outcome === "parry" ? 14 : 30;
    if (outcome === "hurt") e.z = h.z + 1.8;
    if (outcome === "break") h.stamina = 4;
    ticks(s, e.wind, block);
    check(h.effect === outcome);
    check((h.hp === 100) === (outcome === "block" || outcome === "parry"));
    if (outcome === "parry") check(e.wait > 100);
    if (outcome === "block") check(h.stamina === 78);
  }
});
Deno.test("windup, contact, hit stop and moving out of reach", () => {
  const { s, h, e } = duel();
  ticks(s, 18, attack);
  check(e.hp === 500);
  ticks(s, 1, attack);
  check(e.hp < 500 && h.freeze === 5);
  const t = h.attack;
  ticks(s, 5, attack);
  check(h.attack === t);
  const other = duel();
  ticks(other.s, 10, attack);
  other.e.z = -9;
  ticks(other.s, 15, attack);
  check(other.e.hp === 500);
});
Deno.test("roll commits to one direction with shorter invulnerability", () => {
  const { s, h } = duel(), before = h.x;
  ticks(s, 1, [1, 0, 0, 0, 0, 0, 0, 1, 0]);
  ticks(s, 36, walking);
  check(!h.shield && h.evade > 0 && h.stamina === 76);
  ticks(s, 20, walking);
  check(h.x - before > 4 && !h.evade);
});
Deno.test("talent consumes one press without spending mana", () => {
  const { s, h } = duel();
  h.talent = 1;
  h.ready = true;
  const spell = [0, 0, 0, 0, 0, 0, 1, 0];
  ticks(s, 3, [...walking, 1, 0]);
  check(h.power === 3 && h.mana === 55 && !h.pulse);
  ticks(s, 1, walking);
  ticks(s, 1, spell);
  check(h.pulse === 45 && h.mana === 5);
});
Deno.test("the abbey is safe, travel is unrestricted and patrols disengage", () => {
  const s = race("rpg"), q = s.quest, [a, b] = q.heroes;
  ticks(s, 1200, walking);
  check(
    q.foes.length === population && !q.hazards.length &&
      q.foes.every((e) => e.target === -1),
  );
  const run = input(
    null,
    new Set(["KeyW", "ShiftLeft"]),
    false,
    true,
    0,
    freshView(),
  );
  ticks(s, 520, run);
  check(a.z < -40 && q.foes.some((e) => e.target === 0) && b.hp === 100);
  ticks(s, 435, run);
  check(a.z < -80 && a.checkpoint === 1 && a.max === 105);
  check(q.foes.every((e) => e.target < 0));
  ticks(s, 1200, walking);
  check(
    range(q.foes[0], { x: -4, z: -44 }) < 4 && a.max === 105 && a.hp === 105,
  );
  ticks(s, 2350, run);
  check(Math.abs(Math.hypot(a.x, a.z) - coast) < .001 && b.z === 3);
});
Deno.test("independent co-op discovery and respawn persist across a cleared island", () => {
  const s = race("rpg"), q = s.quest, [a, b] = q.heroes;
  Object.assign(a, sites[4]);
  Object.assign(b, sites[7]);
  ticks(s, 1, walking);
  check(a.checkpoint === 4 && b.checkpoint === 7);
  for (const e of q.foes) e.hp = 0;
  a.revive = 5;
  a.z = 0;
  ticks(s, 1800, walking);
  check(
    !q.foes.length && !q.hazards.length && range(a, sites[4]) < 5 &&
      b.checkpoint === 7,
  );
});
Deno.test("a distant co-op partner is never targeted by a local cast and retreat cancels it", () => {
  const s = race("rpg"), q = s.quest, [a, b] = q.heroes;
  a.x = 23;
  a.z = -135;
  ticks(s, 151, walking);
  check(
    q.hazards.length === 1 && range(q.hazards[0], a) < 1 &&
      range(q.hazards[0], b) > 100,
  );
  a.z = 0;
  ticks(s, 1, walking);
  check(!q.hazards.length && q.foes.every((e) => e.target < 0));
});
Deno.test("death and safe respawn, ground warning can be dodged", () => {
  const s = race("rpg"), q = s.quest, h = q.heroes[0];
  ticks(s, 1, walking);
  h.z = -42;
  q.foes[0].boss = true;
  q.hazards.push({ owner: 0, x: h.x, z: h.z, left: 23 });
  ticks(s, 1, [0, 0, 0, 0, 1, 0, 0, 1]);
  check(h.hp === 100);
  h.shield = 0;
  h.hp = 1;
  q.hazards.push({ owner: 0, x: h.x, z: h.z, left: 23 });
  ticks(s, 1, walking);
  check(h.revive === 300);
  ticks(s, 300, walking);
  check(h.hp === h.max && h.shield > 0);
});
Deno.test("join uses the room field in the submitted form", () => {
  const form = {
    querySelector(selector) {
      check(selector === "input");
      return { value: "459613" };
    },
  };
  check(roomCode(form) === "459613");
});
Deno.test("an upgrade does not disable rolling or spend a talent on evade", () => {
  const { s, h } = duel();
  h.talent = 1;
  h.ready = true;
  ticks(s, 1, input(null, new Set(["KeyQ"]), false, true));
  check(h.evade === 56 && h.talent === 1);
  ticks(s, 1, input(null, new Set(["Digit2"]), false, true));
  check(h.talent === 0 && h.max === 128);
});
Deno.test("gamepad and keyboard use the same guard and attack slots", () => {
  const buttons = Array.from(
    { length: 16 },
    (_, i) => ({ value: [2, 6, 12].includes(i) ? 1 : 0 }),
  );
  const pad = input({ buttons, axes: [0, 0] }, new Set(), false, true);
  const keys = input(null, new Set(["Space", "KeyR", "Digit1"]), false, true);
  for (const k of [3, 4, 5, 9]) check(pad[k] === keys[k]);
});

Deno.test("playable rigs provide weighted meshes and combat clips at gameplay ticks", async () => {
  for (const name of ["Knight", "Mage"]) {
    const response = handle(
      new Request("http://localhost/assets/" + name + ".glb"),
    );
    const data = await response.arrayBuffer(), view = new DataView(data);
    const length = view.getUint32(12, true);
    const gltf = JSON.parse(
      new TextDecoder().decode(new Uint8Array(data, 20, length)),
    );
    const attrs = gltf.meshes[0].primitives[0].attributes;
    const count = gltf.accessors[attrs.POSITION].count;
    check(count > 10000 && gltf.nodes[0].skin === 0);
    const read = (id, type, n) => {
      const a = gltf.accessors[id], v = gltf.bufferViews[a.bufferView];
      return new type(
        data,
        28 + length + v.byteOffset + (a.byteOffset || 0),
        n * a.count,
      );
    };
    const joints = read(attrs.JOINTS_0, Uint16Array, 4),
      weights = read(attrs.WEIGHTS_0, Float32Array, 4);
    for (let i = 0; i < count * 4; i += 4) {
      let sum = 0;
      for (let k = i; k < i + 4; k++) {
        check(joints[k] < gltf.skins[0].joints.length);
        sum += weights[k];
      }
      check(Math.abs(sum - 1) < .00001);
    }
    if (name === "Knight") {
      for (const bone of ["SwordGrip", "ShieldGrip"]) {
        check(gltf.nodes.some((n) => n.name === bone));
      }
    }
    const clips = new Map(gltf.animations.map((a) => [a.name, a]));
    for (
      const action of [
        "Idle",
        "Running_A",
        "Running_Strafe_Left",
        "Running_Strafe_Right",
        "Walking_Backwards",
        "Hit_A",
        "Blocking",
        "Block_Hit",
        "Spellcast_Raise",
        "Death_A",
      ]
    ) check(clips.has(action));
    const moves = name === "Knight"
      ? [["1H_Melee_Attack_Slice_Horizontal", 18, 48], [
        "1H_Melee_Attack_Stab",
        18,
        48,
      ], ["1H_Melee_Attack_Chop", 31, 66]]
      : [["Spellcast_Shoot", 22, 60]];
    for (
      const [action, contact, end] of [...moves, ["Dodge_Forward", 56, 56]]
    ) {
      const clip = clips.get(action);
      check(clip.channels.length >= 8);
      const times = read(clip.samplers[0].input, Float32Array, 1);
      check(
        times.some((t) => Math.abs(t * 120 - contact) < .001) &&
          Math.abs(times.at(-1) * 120 - end) < .001,
      );
    }
  }
});

Deno.test("hit stop precedes recoil, kill retains a non-targetable falling body", () => {
  const { s, h, e } = duel();
  ticks(s, 19, attack);
  const z = e.z;
  check(e.freeze > 0 && e.recoil === 18);
  ticks(s, 4, walking);
  check(e.z === z);
  ticks(s, 8, walking);
  check(e.z < z && e.z > z - .41);
  e.hp = 1;
  ticks(s, 48, attack);
  check(
    !s.quest.foes.length && s.quest.fallen.length === 1 && h.weight === "kill",
  );
  ticks(s, 150, walking);
  check(!s.quest.fallen.length);
});
Deno.test("perfect guard cancels the royal follow-up and opens one double-damage riposte", () => {
  const { s, h, e } = duel();
  Object.assign(e, { boss: true, wind: 2, chainStrike: true });
  ticks(s, 2, block);
  check(e.exposed && !e.chainStrike && h.effect === "parry");
  ticks(s, 30, attack);
  check(h.weight === "counter" && e.hp === 438 && !e.exposed);
});
Deno.test("wounded king chains a telegraphed second strike", () => {
  const { s, e } = duel();
  Object.assign(e, { boss: true, wait: 0, hp: 200, range: 4 });
  ticks(s, 1, walking);
  check(e.chainStrike && e.wind === 98);
  ticks(s, 124, walking);
  check(e.followUp && e.wind > 40);
});
Deno.test("both enemy meshes carry movement, attack, stagger and death tracks", async () => {
  for (const name of ["Revenant", "Lich"]) {
    const data = await handle(
      new Request("http://localhost/assets/" + name + ".glb"),
    ).arrayBuffer();
    const n = new DataView(data).getUint32(12, true);
    const gltf = JSON.parse(
      new TextDecoder().decode(new Uint8Array(data, 20, n)),
    );
    check(
      gltf.skins[0].joints.length >= 8 &&
        gltf.meshes[0].primitives[0].attributes.WEIGHTS_0 !== undefined,
    );
    for (
      const action of [
        "Idle",
        "Advance",
        "Collapse",
        "Stagger",
        ...(name === "Lich" ? ["Invoke"] : ["Slash", "Cleave"]),
      ]
    ) {
      const clip = gltf.animations.find((a) => a.name === action);
      check(
        clip.channels.length > 3 &&
          clip.samplers.every((s) => gltf.accessors[s.input].count >= 3),
      );
    }
  }
});

Deno.test("manual orbit remains free, lock is explicit and never jumps to another foe", () => {
  const v = freshView(), h = { x: 0, z: 0, yaw: Math.PI / 2 }, keys = new Set();
  const enemies = [{ slot: 2, x: 4, z: 0 }, { slot: 3, x: -10, z: 0 }];
  look(v, .52, .23);
  for (let i = 0; i < 400; i++) {
    updateView(v, null, keys, false, 1 / 120, h, enemies);
  }
  check(v.yaw === .52 && v.pitch === -.23);
  lock(v, h, enemies);
  updateView(v, null, keys, false, .06, h, enemies);
  check(v.target === 2 && v.yaw > .52);
  updateView(v, null, keys, false, .06, h, [enemies[1]]);
  check(v.target === null);
  lock(v, h, enemies);
  look(v, .1, 0);
  check(v.target === null);
  center(v, h);
  check(v.yaw === Math.PI / 2 && v.pitch === 0);
});
Deno.test("pad drift, diagonal reach and confirm release", () => {
  const p = { axes: [.04, .04, 1, 1], buttons: [{ value: 1 }] };
  check(stick(p, 0).every((a) => a === 0));
  check(Math.abs(Math.hypot(...stick(p, 2)) - 1) < 1e-10);
  const b = new Buttons();
  check(b.sample(p, true)(0));
  check(!b.sample(p)(0) && !b.released);
  p.buttons[0].value = 0;
  b.sample(p);
  check(b.released);
});
Deno.test("trackpad pins side for a drag and keeps clicks distinct from motion", () => {
  const canvas = { addEventListener() {}, setPointerCapture() {} };
  const taps = new Set(), keys = new Set(), views = [freshView(), freshView()];
  const oldWidth = globalThis.innerWidth, oldHeight = globalThis.innerHeight;
  try {
    Object.assign(globalThis, { innerWidth: 1600, innerHeight: 800 });
    bindTrackpad(canvas, views, () => 2, keys, taps);
    const e = { pointerId: 1, clientX: 49, clientY: 200, type: "pointerup" };
    canvas.onpointerdown(e);
    canvas.onpointermove({ ...e, clientX: 950 });
    check(views[0].moveX === 1 && views[1].moveX === 0 && views[0].fastDrag);
    canvas.onpointerup(e);
    check(!taps.size && views[0].moveX === 0);
    canvas.onpointerdown({ ...e, clientX: 997 });
    canvas.onpointerup(e);
    check(taps.has("ShiftRight"));
    canvas.onpointerdown({ ...e, button: 2 });
    check(keys.has("KeyR"));
    canvas.onpointercancel({ ...e, type: "pointercancel" });
    check(!keys.size);
  } finally {
    Object.assign(globalThis, { innerWidth: oldWidth, innerHeight: oldHeight });
  }
});
Deno.test("compiled runner supports directional strikes, free orbit and airborne attacks", () => {
  const { s, h } = duel();
  const control = (...codes) =>
    input(null, new Set(codes), false, true, 0, freshView());
  ticks(s, 1, control("KeyD", "KeyV"));
  check(h.combo === 3 && h.stamina === 78 && h.aim === Math.PI / 2);
  ticks(s, 6, control("KeyA"));
  check(h.aim === Math.PI / 2);
  const other = duel();
  ticks(other.s, 20, control("KeyC", "KeyW", "ShiftLeft"));
  check(other.h.sprinting && other.h.height > .9);
  ticks(other.s, 1, control("Space"));
  check(other.h.combo === 3);
  ticks(other.s, 100, control("KeyC"));
  check(!other.h.height && other.h.landings === 1);
});
Deno.test("identical sprint and jump at 60 and 120 Hz with independent second player", () => {
  function run(hz) {
    const s = race("rpg");

    const left = input(
      null,
      new Set(["KeyC", "KeyA", "ShiftLeft"]),
      false,
      true,
      0,
      freshView(),
    );
    const right = input(
      null,
      new Set(["ArrowRight"]),
      true,
      true,
      0,
      freshView(),
    );
    for (let i = 0; i < hz; i++) advance(s, [left, right], 1 / hz);
    const [a, b] = s.quest.heroes;
    check(a.x < -12 && b.x > 8 && a.landings === 1 && !b.landings);
    return JSON.stringify(s.quest.heroes);
  }
  check(run(60) === run(120));
});
Deno.test("Wasm audio kernel produces finite, distinct PCM envelopes", async () => {
  const result = handle(new Request("http://localhost/assets/kernels.wasm"));
  check(result.headers.get("content-type") === "application/wasm");
  const { instance } = await WebAssembly.instantiate(
    await result.arrayBuffer(),
  );
  const api = instance.exports;
  function rms(body) {
    const ptr = api.foley(8000, 71, .3, body, 99 / 24000);
    const pcm = new Float32Array(api.memory.buffer, ptr, 8000);
    check(pcm.every(Number.isFinite) && Math.abs(pcm.at(-1)) < .001);
    return Math.sqrt(pcm.reduce((acc, v) => acc + v * v, 0) / pcm.length);
  }
  check(rms(.6) > rms(.08) && rms(.08) > .01);
});
Deno.test("held movement cannot navigate the menu on exit", () => {
  const b = new Buttons(), pad = { axes: [0, -1], buttons: [] };
  b.sample(pad);
  check(!b.sample(pad, true)(12));
  pad.axes[1] = 0;
  b.sample(pad, true);
  pad.axes[1] = -1;
  check(b.sample(pad, true)(12));
});

Deno.test("inland terrain always stays above sea level", () => {
  for (let x = -coast; x <= coast; x += 2) {
    for (let z = -coast; z <= coast; z += 2) {
      if (Math.hypot(x, z) <= coast) {
        check(elevation(x, z) > -2.84);
      }
    }
  }
});

Deno.test("LAN snapshots preserve the party but isolate distant encounters", () => {
  const s = race("rpg"), q = s.quest;
  Object.assign(q.heroes[1], { x: 38, z: -188 });
  ticks(s, 1, walking);
  const here = visibleState(s, 0).quest, there = visibleState(s, 1).quest;
  check(!here.foes.some((e) => e.boss) && there.foes.some((e) => e.boss));
  check(here.heroes[1].z === -188 && q.foes.length === population);
  check(!here.foes.some((e) => there.foes.includes(e)));
});
Deno.test("a field kill survives leaving and returning without a timed replacement", () => {
  const { s, h, e } = duel();
  e.hp = 1;
  ticks(s, 19, attack);
  check(!s.quest.foes.length && h.xp === 1);
  h.z = 10;
  ticks(s, 800, walking);
  h.z = -42;
  ticks(s, 100, walking);
  check(!s.quest.foes.length && !s.quest.hazards.length);
});

const use = input(null, new Set(["KeyZ"]), false, true, 0, freshView());
const positionAt = (h, p) => {
  h.x = p.x;
  h.z = p.z;
};
Deno.test("the party can open and turn in once even with simultaneous input", () => {
  const s = race("rpg"), q = s.quest;
  ticks(s, 1, use);
  check(q.jobs[0] === 1);
  for (const chest of chests.slice(0, 2)) {
    ticks(s, 1, walking);
    for (const h of q.heroes) positionAt(h, chest);
    ticks(s, 18, use, use);
  }
  check(
    q.opened === 3 &&
      q.heroes.every((h) => h.gear[0] === 1 && h.gear[1] === 1 && !h.power),
  );
  ticks(s, 1, walking);
  for (const h of q.heroes) positionAt(h, people[0]);
  ticks(s, 10, use, use);
  check(
    q.jobs[0] === 2 && q.heroes.every((h) => h.gear[0] === 2 && h.xp === 1),
  );
  const next = race("rpg");
  restore(next, JSON.parse(JSON.stringify(pack(q))));
  ticks(next, 5, use, use);
  for (const h of next.quest.heroes) positionAt(h, chests[0]);
  ticks(next, 1, walking);
  ticks(next, 3, use, use);
  check(
    next.quest.heroes.every((h) => h.xp === 1 && !h.power && h.gear[0] === 2),
  );
});
Deno.test("all contracts accept earlier exploration, kills and chest progress", () => {
  const s = race("rpg"), q = s.quest, h = q.heroes[0];
  ticks(s, 1, walking);
  q.life = q.life.map(() => 0);
  q.opened = 3;
  q.heroes[1].visited = (1 << sites.length) - 1;
  for (const p of people) {
    positionAt(h, p);
    ticks(s, 1, use);
    check(q.jobs[p.id] === 1);
    ticks(s, 1, walking);
    ticks(s, 1, use);
    ticks(s, 1, walking);
  }
  check(
    q.jobs.every((j) => j === 2) &&
      q.heroes.every((h) =>
        h.level === 2 && h.xp === 2 && h.gear.every((t) => t === 4)
      ),
  );
});
Deno.test("weapon, armor and charm affect damage while pickups survive a reload", () => {
  const base = duel(), equipped = duel();
  equipped.h.gear = [2, 2, 2];
  for (const d of [base, equipped]) ticks(d.s, 19, attack);
  check(base.e.hp - equipped.e.hp === 10);
  for (const d of [base, equipped]) {
    d.h.freeze = d.e.freeze = 0;
    d.e.recoil = 0;
    d.e.wind = 1;
    ticks(d.s, 1, walking);
    ticks(d.s, 1, [0, 0, 0, 0, 0, 0, 1, 0, 0]);
  }
  check(equipped.h.hp - base.h.hp === 4 && base.e.hp - equipped.e.hp === 34);
  const { s, h, e } = duel();
  e.hp = 1;
  ticks(s, 19, attack);
  check(s.quest.drops[0]?.type === "gear" && s.quest.life[0] === 0);
  const next = race("rpg", [0]);
  restore(next, pack(s.quest));
  const restored = next.quest.heroes[0];
  check(restored.xp === h.xp);
  positionAt(restored, next.quest.drops[0]);
  ticks(next, 2, walking);
  check(
    restored.gear[0] === 1 && !next.quest.drops.length &&
      !next.quest.foes.some((e) => e.slot === 0),
  );
});
function memorySlot() {
  const map = new Map();
  const store = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
  const open = (id = "test", seats = [0]) => openSlot(id, seats, () => store);
  return { map, store, open };
}
Deno.test("autosave checkpoints, health, talent and gear without serializing active combat", () => {
  const { open } = memorySlot();
  const slot = open(), s = race("rpg", [0]), q = s.quest, h = q.heroes[0];
  positionAt(h, sites[5]);
  ticks(s, 1, walking);
  Object.assign(h, {
    gear: [3, 2, 1],
    hp: 74,
    xp: 2,
    level: 3,
    power: 2,
    talent: 1,
    attack: 42,
    evade: 4,
  });
  check(slot.write(q, 10) === "已自动保存");
  h.x += 1;
  slot.write(q, 50);
  check(open().data.heroes[0].x !== h.x);
  slot.write(q, 51, true);
  const next = race("rpg", [0]);
  restore(next, open().data);
  const copy = next.quest.heroes[0];
  check(copy.x === h.x && copy.visited === h.visited && copy.checkpoint === 5);
  check(
    copy.hp === 74 && copy.level === 3 && copy.talent === 1 &&
      copy.gear.join() === "3,2,1" && !copy.evade && !copy.attack,
  );
  check(!open("mage", [1]).data && !open("split", [0, 1]).data);
  h.hp = 0;
  h.revive = 140;
  slot.write(q, 52, true);
  const revived = race("rpg", [0]);
  restore(revived, open().data);
  check(
    revived.quest.heroes[0].hp === h.max &&
      range(revived.quest.heroes[0], sites[5]) < 4,
  );
});
Deno.test("unreadable, stale or denied storage never wipes an existing slot", () => {
  const { map, open, store } = memorySlot();
  const s = race("rpg", [0]);
  ticks(s, 1, walking);
  const older = open(), slot = open();
  slot.write(s.quest, 5);
  const [key] = map.keys(), first = map.get(key);
  s.quest.heroes[0].power = 2;
  check(older.write(s.quest, 6).includes("其他窗口") && map.get(key) === first);
  slot.write(s.quest, 7, true);
  map.set(key, "{");
  check(open().data.heroes[0].power === 0);
  map.set(key + "/previous", "invalid");
  const broken = open();
  check(broken.blocked);
  broken.write(s.quest, 8);
  check(map.get(key) === "{");
  map.set(key, first);
  store.setItem = () => {
    throw Error("quota");
  };
  check(
    open().write(s.quest, 12).includes("未能保存") && map.get(key) === first,
  );
  check(
    openSlot("no-storage", [1], () => {
      throw Error("blocked");
    }).blocked,
  );
});
Deno.test("unsupported and malformed snapshots are rejected before state changes", () => {
  const s = race("rpg", [0]);
  ticks(s, 1, walking);
  for (
    const edit of [
      (d) => d.version = 9,
      (d) => d.heroes[0].level = 999,
      (d) => d.heroes[0].gear[1] = -1,
      (d) => d.heroes[0].z = Infinity,
      (d) => d.drops = [{ source: 0, x: 0, z: 0 }],
      (d) => d.jobs[1] = 4,
      (d) => d.heroes[0].visited = 0,
      (d) => d.heroes[1] = d.heroes[0],
    ]
  ) {
    const bad = pack(s.quest);
    edit(bad);
    let rejected = false;
    try {
      restore(s, bad);
    } catch {
      rejected = true;
    }
    check(rejected && s.quest.heroes[0].level === 1);
  }
});
