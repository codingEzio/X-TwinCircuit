// The simulation, terrain renderer and compass share the same island coordinates.
// North is -Z. The tide line and distant mountains mark the edge of the island.
export const coast = 244;
export const sites = [
  { name: "星落修院", x: 0, z: 0, kind: "abbey" },
  { name: "松风隘口", x: 0, z: -82, kind: "gate" },
  { name: "霜冠王城", x: 38, z: -196, kind: "keep" },
  { name: "琥珀林", x: 119, z: -96, kind: "grove" },
  { name: "白帆灯塔", x: 203, z: 18, kind: "tower" },
  { name: "风车牧场", x: 83, z: 132, kind: "mill" },
  { name: "潮汐石阵", x: -59, z: 192, kind: "circle" },
  { name: "沉钟渡口", x: -162, z: 72, kind: "gate" },
  { name: "雾隐古塔", x: -152, z: -111, kind: "tower" },
];
export const roads = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [8, 1],
  [0, 5],
  [0, 7],
  [0, 3],
];
export const range = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function elevation(x, z) {
  const r = Math.hypot(x, z);
  if (r < 22) return 0;
  const ridge = Math.sin(.041 * x + .018 * z) * 2.6 + Math.cos(.054 * z) * 1.8 +
    Math.sin(.079 * x - .087 * z) * .66 + Math.max(0, -z - 92) * .061;
  return Math.min(1, (r - 22) / 27) * Math.max(-2.15, ridge * .72) *
      Math.max(0, Math.min(1, (coast - r - 11) / 28)) -
    Math.max(0, r - coast + 11) * .24;
}

export function pathDistance(x, z) {
  let best = Infinity;
  for (const [from, to] of roads) {
    const a = sites[from], b = sites[to], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)),
    );
    const u = x - a.x - t * dx, v = z - a.z - t * dz;
    best = Math.min(best, u * u + v * v);
  }
  return Math.sqrt(best);
}

// Fixed patrols have persistent identities. A kill removes that enemy for
// the rest of this expedition, even after the last stronghold falls.
const posts = [
  [-4, -44, "guard"],
  [9, -50, "rogue"],
  [23, -136, "caster"],
  [17, -132, "guard"],
  [36, -179, "boss"],
  [43, -174, "guard"],
  [86, -54, "rogue"],
  [146, -62, "guard"],
  [153, -57, "caster"],
  [156, 39, "guard"],
  [63, 86, "rogue"],
  [69, 90, "guard"],
  [-31, 144, "caster"],
  [-100, 95, "guard"],
  [-97, 87, "rogue"],
  [-78, 44, "rogue"],
  [-173, -20, "guard"],
  [-166, -25, "guard"],
  [-114, -89, "caster"],
  [-67, -93, "guard"],
];
export const royalPost = posts.findIndex((p) => p[2] === "boss");
export const population = posts.length;
export function patrols(coop) {
  return posts.map(([x, z, type], slot) => {
    const boss = type === "boss",
      caster = type === "caster",
      rogue = type === "rogue";
    const hp = Math.round(
      (boss ? 800 : caster ? 85 : rogue ? 64 : 78) * (coop ? 1.4 : 1),
    );
    return {
      slot,
      x,
      z,
      boss,
      caster,
      rogue,
      hp,
      max: hp,
      range: boss ? 4 : 2.25,
      yaw: 0,
      wind: 0,
      wait: 0,
      hit: 0,
      recoil: 0,
      freeze: 0,
      casting: 0,
      recovery: 0,
      target: -1,
      cooldown: caster ? 150 : 190,
    };
  });
}

function stride(e, dx, dz, speed) {
  const d = Math.hypot(dx, dz);
  if (d < .03) return;
  e.yaw = Math.atan2(dx, dz);
  e.x += dx / d * speed / 120;
  e.z += dz / d * speed / 120;
  e.moving = true;
}

export function focus(e, heroes, time) {
  const [x, z] = posts[e.slot];
  const wasAlert = e.target >= 0;
  let best = wasAlert ? 20 : e.boss ? 14 : 10;
  e.target = -1;
  for (let i = 0; i < heroes.length; i++) {
    const h = heroes[i];
    if (!h.active || h.revive || Math.hypot(h.x - x, h.z - z) > 26) continue;
    const d = range(h, e);
    if (d < best) {
      e.target = i;
      best = d;
    }
  }
  if (e.target >= 0) return heroes[e.target];
  if (wasAlert) {
    e.wind = e.casting = e.recovery = 0;
    e.followUp = e.chainStrike = false;
    e.cooldown = 150;
  }
  // Walk back instead of teleporting. Keep damage when players retreat.
  const t = time / 420 + e.slot * 2.4;
  if (!e.freeze && !e.recoil && !e.hit) {
    const reach = e.boss ? 1 : 3;
    stride(
      e,
      x + Math.sin(t) * reach - e.x,
      z + Math.cos(t) * reach - e.z,
      wasAlert ? 3 : 2,
    );
  }
}

export function discover(h) {
  for (let i = 0; i < sites.length; i++) {
    if (range(h, sites[i]) > 6) continue;
    h.checkpoint = i;
    if (h.visited & (1 << i)) return;
    h.visited |= 1 << i;
    h.notice = 300;
    h.max += 5;
    h.hp = h.max;
    h.mana = 100;
    return;
  }
}

// The same collision discs drive instanced scenery and both simulations.
// Leave the road network unobstructed and the interiors of landmarks open.
const grid = new Map();
const cell = (x, z) => Math.floor(x / 10) * 1000 + Math.floor(z / 10);
export const scenery = [];
function prop(kind, x, z, r, h) {
  const p = { kind, x, z, r, h };
  scenery.push(p);
  const key = cell(x, z);
  if (!grid.has(key)) grid.set(key, []);
  grid.get(key).push(p);
}
for (let i = 0; i < 24; i++) {
  if (i % 3 === 0) continue;
  const a = i * Math.PI / 12;
  prop("column", Math.sin(a) * 16.6, Math.cos(a) * 16.6, 1, 7);
}
let seed = 1325;
const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (let i = 0; i < 2300; i++) {
  const x = rand() * 480 - 240, z = rand() * 480 - 240;
  const r = Math.hypot(x, z);
  if (
    r < 25 || r > 232 || pathDistance(x, z) < 4 ||
    sites.some((s) => range(s, { x, z }) < 14)
  ) continue;
  const h = 3 + rand() * 7;
  if (rand() < .19) prop("rock", x, z, .65 + rand() * 1.45, h * .24);
  else if (z < 10 || rand() < .38) prop(x > 55 ? "oak" : "pine", x, z, .28, h);
}
for (const { x, z, kind } of sites) {
  if (kind === "abbey") continue;
  if (kind === "circle" || kind === "grove") {
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI * 2 / 9;
      prop(
        kind === "circle" ? "pillar" : "oak",
        x + Math.sin(a) * 9,
        z + Math.cos(a) * 9,
        .78,
        kind === "circle" ? 5 : 14,
      );
    }
  } else if (kind === "gate" || kind === "keep") {
    for (const side of [-1, 1]) {
      prop(kind, x + side * 8, z - 4, 2.6, kind === "keep" ? 22 : 10);
    }
  } else prop(kind, x + 7, z - 5, 3, kind === "mill" ? 10 : 17);
}
export function avoidProps(actor) {
  const center = cell(actor.x, actor.z);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const props = grid.get(center + dx * 1000 + dz);
      if (!props) continue;
      for (const p of props) {
        const x = actor.x - p.x, z = actor.z - p.z;
        const radius = p.r + .38;
        if (x * x + z * z >= radius * radius) continue;
        const d = Math.hypot(x, z);
        actor.x = p.x + (d ? x / d : 1) * radius;
        actor.z = p.z + (d ? z / d : 0) * radius;
      }
    }
  }
}
