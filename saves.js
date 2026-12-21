import { chests, enemyDrop, people } from "./adventure.js";
import { coast, patrols, sites } from "./world.js";

// Persist permanent progress, never animation state, held inputs or room codes.
// The same allowlist is used at both the browser and WebSocket boundaries.
const fields = [
  "level",
  "xp",
  "power",
  "vigor",
  "talent",
  "hp",
  "max",
  "mana",
  "checkpoint",
  "visited",
  "x",
  "z",
  "yaw",
];
export function pack(q) {
  return {
    version: 1,
    opened: q.opened,
    jobs: q.jobs.slice(),
    life: q.life.slice(),
    drops: q.drops.map(({ source, x, z }) => ({ source, x, z })),
    heroes: q.heroes.map((h) =>
      h.active
        ? {
          ...Object.fromEntries(fields.map((key) => [key, h[key]])),
          gear: h.gear.slice(),
        }
        : null
    ),
  };
}
function requireValid(test) {
  if (!test) throw new Error("Invalid expedition");
}
function integer(value, max, min = 0) {
  requireValid(Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}
function list(items, n) {
  requireValid(Array.isArray(items) && items.length === n);
  return items;
}
function position(p) {
  requireValid(
    Number.isFinite(p.x) && Number.isFinite(p.z) &&
      Math.hypot(p.x, p.z) <= coast + .01,
  );
  return { x: p.x, z: p.z };
}
export function validate(data, seats) {
  requireValid(data?.version === 1);
  const posts = patrols(seats.length === 2);
  const opened = integer(data.opened, 2 ** chests.length - 1);
  const jobs = list(data.jobs, people.length).map((v) => integer(v, 2));
  const life = list(data.life, posts.length).map((v, i) =>
    integer(v, posts[i].max, -1)
  );
  const seen = new Set();
  requireValid(Array.isArray(data.drops) && data.drops.length <= posts.length);
  const drops = data.drops.map((p) => {
    const source = integer(p.source, posts.length - 1);
    requireValid(life[source] === 0 && !seen.has(source));
    seen.add(source);
    return { source, ...position(p) };
  });
  const heroes = list(data.heroes, 2).map((h, id) => {
    if (!seats.includes(id)) {
      requireValid(h === null);
      return null;
    }
    requireValid(h && Number.isFinite(h.yaw));
    const max = integer(h.max, 600, 100);
    const visited = integer(h.visited, 2 ** sites.length - 1, 1);
    const checkpoint = integer(h.checkpoint, sites.length - 1);
    requireValid((visited & 1) && (visited & (1 << checkpoint)));
    return {
      ...position(h),
      yaw: h.yaw,
      max,
      visited,
      checkpoint,
      level: integer(h.level, 12, 1),
      xp: integer(h.xp, 2),
      power: integer(h.power, 100),
      vigor: integer(h.vigor, 11),
      talent: integer(h.talent, 11),
      hp: integer(h.hp, max),
      mana: integer(h.mana, 100),
      gear: list(h.gear, 3).map((v) => integer(v, 4)),
    };
  });
  return { version: 1, opened, jobs, life, drops, heroes };
}
export function restore(state, data) {
  const q = state.quest;
  const saved = validate(data, state.seats);
  const posts = patrols(state.seats.length === 2);
  q.opened = saved.opened;
  q.life = saved.life;
  q.jobs = saved.jobs;
  q.drops = saved.drops.map((d) =>
    enemyDrop({ ...posts[d.source], x: d.x, z: d.z })
  );
  saved.heroes.forEach((p, i) => {
    if (!p) return;
    const h = q.heroes[i];
    Object.assign(h, p);
    if (!h.hp) {
      const site = sites[h.checkpoint];
      h.x = site.x + (i ? 2 : -2);
      h.z = site.z + 3;
      h.hp = h.max;
    }
    h.shield = 150;
  });
}

// Two independent keys protect the last good snapshot if a write fails.
// Never replace a slot changed in another tab during this session.
export function openSlot(key, seats, store = () => globalThis.localStorage) {
  const name = "twin-circuit/expedition/" + key;
  let raw = null, data = null, prior = null, warning = "", blocked = false;
  try {
    raw = store().getItem(name);
    prior = store().getItem(name + "/previous");
    if (raw !== null || prior !== null) {
      try {
        data = validate(JSON.parse(raw), seats);
      } catch {
        data = validate(JSON.parse(prior), seats);
        warning = "已恢复上一次存档";
      }
    }
  } catch {
    blocked = true;
    warning = raw !== null || prior !== null
      ? "存档无法读取，已保留原档"
      : "浏览器存储不可用";
  }
  let previousChanges = -1, next = 0, last = data ? JSON.stringify(data) : null;
  let recovering = !!warning && !!data;
  function write(q, now, force = false) {
    if (
      blocked || !q?.time ||
      (!force && now < next && previousChanges === q.changes)
    ) return;
    next = now + 2000;
    previousChanges = q.changes;
    try {
      const nextRaw = JSON.stringify(validate(pack(q), seats));
      if (!recovering && nextRaw === last) return;
      const storage = store();
      if (storage.getItem(name) !== raw) {
        blocked = true;
        return "其他窗口已更新，已停止写入";
      }
      if (last !== null) storage.setItem(name + "/previous", last);
      storage.setItem(name, nextRaw);
      recovering = false;
      raw = last = nextRaw;
      return "已自动保存";
    } catch {
      return "未能保存，请检查浏览器存储";
    }
  }
  return { data, warning, blocked, write };
}
