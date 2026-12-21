import { collect, earnXP, enemyDrop, interact, progress } from "./adventure.js";
import { advanceRunner } from "./kernels.js";
// All combat timers count 120 Hz simulation ticks. No renderer or wall clock.
import { avoidProps, coast, discover, focus, patrols, sites } from "./world.js";
export function quest() {
  return {
    ...progress(),
    time: 0,
    foes: [],
    fallen: [],
    hazards: [],
    drops: [],
    heroes: [0, 1].map((i) => ({
      active: false,
      gear: [0, 0, 0],
      newsTime: 0,
      checkpoint: 0,
      visited: 1,
      notice: 0,
      height: 0,
      vertical: 0,
      jumpHeld: false,
      landings: 0,
      steps: 0,
      stride: 0,
      sprinting: false,
      stamina: 100,
      guard: false,
      guardTicks: 0,
      breakTime: 0,
      impact: 0,
      effect: "",
      serial: 0,
      combo: 0,
      chain: 0,
      freeze: 0,
      rollX: 0,
      rollZ: 0,
      serialAttack: 0,
      x: i ? 1.7 : -1.7,
      z: 3,
      yaw: Math.PI,
      hp: 100,
      max: 100,
      mana: 55,
      level: 1,
      xp: 0,
      power: 0,
      talent: 0,
      vigor: 0,
      ready: false,
      nitro: 1,
      charge: 0,
      dash: 0,
      evade: 0,
      shield: 0,
      hit: 0,
      revive: 0,
      attack: 0,
      pulse: 0,
      moving: false,
      tx: 0,
      tz: 0,
    })),
  };
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function clamp(p) {
  const scale = Math.min(1, coast / Math.max(.001, Math.hypot(p.x, p.z)));
  p.x *= scale;
  p.z *= scale;
}
function recoil(e, h, force) {
  const d = Math.max(.1, distance(h, e));
  e.kx = (e.x - h.x) * force / d;
  e.kz = (e.z - h.z) * force / d;
  e.recoil = 18;
}
function slide(e) {
  if (!e.recoil) return;
  // Linear deceleration. Weights 18..1 sum to 171.
  e.x += e.kx * e.recoil / 171;
  e.z += e.kz * e.recoil / 171;
  e.recoil--;
  clamp(e);
}
function strike(q, h, e, amount, pulse = false) {
  if (e.hp <= 0) return;
  const counter = e.exposed > 0;
  const heavy = pulse || h.combo === 3 || counter;
  const damage = Math.round(amount * (counter ? 2 : 1));
  e.hp = Math.max(0, e.hp - damage);
  q.life[e.slot] = e.hp;
  q.changes++;
  e.target = q.heroes.indexOf(h);
  e.exposed = 0;
  e.hit = e.hitMax = heavy ? 39 : 19;
  recoil(e, h, e.boss ? .18 : heavy ? 1.45 : .4);
  if (heavy && !e.boss) {
    e.wind = 0;
    e.wait = 52;
    e.recovery = 0;
  }
  const stop = counter ? 14 : heavy ? 11 : e.hp ? 5 : 9;
  e.freeze = stop;
  h.freeze = Math.max(h.freeze, stop);
  feedback(h, "strike", e, damage);
  h.weight = counter ? "counter" : !e.hp ? "kill" : heavy ? "heavy" : "light";
  if (e.hp) return;
  q.fallen.push({ ...e, life: 126 });
  for (const ally of q.heroes) if (ally.active) earnXP(ally);
  q.drops.push(enemyDrop(e));
}
function feedback(h, kind, target, amount = 0) {
  h.serial++;
  h.weight = kind;
  h.effect = kind;
  h.impact = 30;
  h.fx = target.x;
  h.fz = target.z;
  h.amount = amount;
}
function defend(h, e) {
  const damage = (e.boss ? 36 : 16) - 2 * h.gear[1];
  const front =
    (e.x - h.x) * Math.sin(h.aim) + (e.z - h.z) * Math.cos(h.aim) >= 0;
  if (h.guard && front) {
    if (h.guardTicks <= 19) {
      feedback(h, "parry", e);
      h.shield = 38;
      h.mana = Math.min(100, h.mana + 24);
      e.wait = 156;
      e.hit = e.hitMax = 42;
      e.exposed = 142;
      e.chainStrike = false;
      e.recovery = 0;
      recoil(e, h, .46);
      h.freeze = e.freeze = 10;
      return;
    }
    h.stamina = Math.max(0, h.stamina - (e.boss ? 42 : 22));
    if (h.stamina > 0) {
      feedback(h, "block", e);
      h.shield = 16;
      return;
    }
    h.guard = false;
    h.breakTime = 80;
  }
  feedback(h, h.breakTime ? "break" : "hurt", h);
  h.hit = 24;
  h.shield = 55;
  h.hp = Math.max(0, h.hp - damage);
  if (!h.hp) h.revive = 300;
}
function player(q, h, i, keys) {
  if (h.notice) h.notice--;
  if (h.newsTime) h.newsTime--;
  const use = !!keys[13];
  if (use && !h.using) interact(q, h);
  h.using = use;
  if (h.impact) h.impact--;
  if (h.freeze) {
    h.freeze--;
    return;
  }
  if (h.breakTime) h.breakTime--;
  if (h.chain) h.chain--;

  for (const k of ["dash", "evade", "shield", "hit", "attack", "pulse"]) {
    if (h[k]) h[k]--;
  }
  if (h.revive) {
    h.height = h.vertical = 0;
    h.sprinting = false;
    if (!--h.revive) {
      h.hp = h.max;
      const site = sites[h.checkpoint];
      h.x = site.x + (i ? 2 : -2);
      h.z = site.z + 3;
      h.guard = false;
      h.queued = 0;
      h.shield = 240;
    }
    return;
  }
  const [
    right,
    sprint,
    jump,
    attack,
    guard,
    forward = 0,
    spell = 0,
    dodge = 0,
    angle = 0,
    offense = 0,
    health = 0,
    free = 0,
    heavy = 0,
  ] = keys;
  const yaw = angle * Math.PI;
  if (h.talent) {
    if (!offense && !health) h.ready = true;
    if (h.ready && (offense || health)) {
      q.changes++;
      h.talent--;
      h.ready = false;
      if (offense) h.power += 3;
      else {
        h.max += 28;
        h.hp = h.max;
        h.vigor++;
      }
    }
  }

  if ((attack || heavy) && h.attack > 0 && h.attack <= 17) {
    h.queued = heavy ? 2 : 1;
  }
  const queued = !h.attack ? h.queued : 0;
  if (!h.attack) h.queued = 0;
  h.guard = !!guard && !h.evade && !h.attack && !h.breakTime;
  h.guardTicks = h.guard ? h.guardTicks + 1 : 0;
  if (!h.guard && !h.evade && !h.breakTime) {
    h.stamina = Math.min(100, h.stamina + .26);
  }
  if (
    dodge && !h.height && !h.dash && !h.breakTime &&
    h.stamina >= 24 && h.attack < 20
  ) {
    h.stamina -= 24;
    h.dash = Math.max(65, 105 - h.vigor * 8);
    h.evade = 56;
    h.shield = 36;
    h.guard = false;
    h.attack = 0;
    h.queued = 0;
  }
  h.strafe = free && !h.guard ? 0 : right;
  h.forward = free && !h.guard ? -1 : forward;
  const wantsHeavy = heavy || queued === 2;
  const strikeNow = attack || wantsHeavy || queued;
  advanceRunner(
    h,
    right,
    forward,
    yaw,
    coast,
    free,
    // Older clients mirrored W/S into both pedal slots.
    keys.length >= 13 && sprint,
    keys.length >= 13 && jump,
    strikeNow,
  );
  if (h.evade || h.breakTime) return;
  if (strikeNow && !h.guard && !h.attack) {
    const powered = wantsHeavy && h.stamina >= 22;
    if (powered) h.stamina -= 22;
    h.combo = powered || h.height > .28 ? 3 : h.chain ? h.combo % 3 + 1 : 1;
    h.chain = 115;
    h.attack = i ? 60 : h.combo === 3 ? 66 : 48;
    h.duration = h.attack;
    h.serialAttack++;
  }
  // Commit into a nearby opponent only during wind-up, never on a whiff.
  if (!i && h.attack) {
    const lead = (h.combo === 3 ? 31 : 18) - (h.duration - h.attack);
    if (lead > 0 && lead <= 10) {
      const dx = Math.sin(h.aim), dz = Math.cos(h.aim);
      const enemy = q.foes.find((e) =>
        e.hp && distance(e, h) < 3.9 &&
        ((e.x - h.x) * dx + (e.z - h.z) * dz) > .78 * distance(e, h)
      );
      if (enemy) {
        const lunge = Math.min(
          Math.max(0, distance(enemy, h) - 1.62),
          h.combo === 2 ? .085 : .063,
        );
        h.x += dx * lunge;
        h.z += dz * lunge;
        clamp(h);
      }
    }
  }
  // Resolve contact at the active frame, including misses and targets that moved away.
  if (
    h.attack && h.duration - h.attack === (i ? 22 : h.combo === 3 ? 31 : 18)
  ) {
    const targets = q.foes.filter((e) => {
      const d = distance(h, e);
      const alignment =
        ((e.x - h.x) * Math.sin(h.aim) + (e.z - h.z) * Math.cos(h.aim)) /
        Math.max(d, .001);
      return e.hp && d < (i ? 12 : 2.92) && alignment > (i ? .70 : .03);
    }).sort((a, b) => distance(h, a) - distance(h, b));
    h.tx = h.x + Math.sin(h.aim) * 10;
    h.tz = h.z + Math.cos(h.aim) * 10;
    if (targets.length) {
      h.mana = Math.min(100, h.mana + 12);
      h.tx = targets[0].x;
      h.tz = targets[0].z;
      for (const e of i ? targets.slice(0, 1) : targets) {
        strike(
          q,
          h,
          e,
          ((i ? 31 : 27) + 4 * h.level + 3 * h.power + 5 * h.gear[0]) *
            (h.combo === 3 ? 1.75 : 1),
        );
      }
    }
  }
  if (spell && h.mana >= 50 && !h.pulse) {
    h.mana -= 50;
    h.pulse = 45;
    for (const e of q.foes) {
      if (distance(h, e) < 7.5) {
        strike(q, h, e, 58 + h.level * 9 + h.power * 4 + 12 * h.gear[2], true);
      }
    }
  }
  q.drops = q.drops.filter((d) => {
    if (distance(h, d) > 1.45) return true;
    collect(q, h, d);
    return false;
  });
}
export function battle(q, inputs) {
  if (!q.heroes.some((h) => h.active)) return;
  if (!q.time) {
    q.foes = patrols(q.heroes.every((h) => h.active)).filter((e) =>
      q.life[e.slot] !== 0
    );
    for (const e of q.foes) if (q.life[e.slot] > 0) e.hp = q.life[e.slot];
  }
  q.time++;
  q.fallen = q.fallen.filter((e) => {
    if (e.freeze) {
      e.freeze--;
      return true;
    }
    slide(e);
    return --e.life > 0;
  });
  q.heroes.forEach((h, i) => {
    if (!h.active) return;
    player(q, h, i, inputs[i]);
    avoidProps(h);
    const checkpoint = h.checkpoint;
    if (!h.revive) discover(h);
    if (h.checkpoint !== checkpoint) q.changes++;
  });
  q.foes = q.foes.filter((e) => e.hp);
  const live = q.heroes.filter((h) => h.active && !h.revive);
  for (const e of q.foes) {
    e.moving = false;
    const target = focus(e, q.heroes, q.time);
    avoidProps(e);
    if (!target || !(e.caster || e.boss) || e.freeze || e.hit) continue;
    if (--e.cooldown <= 0 && !e.wind && !e.recovery) {
      if (e.caster) e.casting = 112;
      e.cooldown = e.boss ? 205 : 285;
      q.hazards.push({ owner: e.slot, x: target.x, z: target.z, left: 112 });
    }
  }
  q.hazards = q.hazards.filter((zone) => {
    if (!q.foes.some((e) => e.slot === zone.owner && e.target >= 0)) {
      return false;
    }
    if (--zone.left === 22) {
      for (const h of live) {
        if (h.shield || h.height > .66 || distance(h, zone) > 3.3) continue;
        feedback(h, "hurt", h);
        h.hp = Math.max(0, h.hp - (34 - 2 * h.gear[1]));
        h.hit = 26;
        h.shield = 58;
        if (!h.hp) h.revive = 300;
      }
    }
    return zone.left > 0;
  });
  for (const e of q.foes) {
    if (e.casting) e.casting--;
    if (e.freeze) {
      e.freeze--;
      continue;
    }
    if (e.exposed) e.exposed--;
    if (e.target < 0) {
      if (e.hit) e.hit--;
      if (e.wait) e.wait--;
      slide(e);
      continue;
    }
    if (e.recovery && !--e.recovery && e.chainStrike) {
      e.followUp = true;
      e.chainStrike = false;
      e.wind = e.windMax = 47;
    }
    if (e.hit) e.hit--;
    if (e.recoil) {
      slide(e);
      if (!e.boss) continue;
    }
    if (e.wait) e.wait--;
    if (e.wind) {
      if (!--e.wind) {
        e.wait = 82;
        e.recovery = 26;
        for (const h of live) {
          if (!h.shield && distance(e, h) <= e.range) defend(h, e);
        }
      }
      continue;
    }
    if (!live.length || e.wait > 82 || e.recovery || e.casting) continue;
    const h = q.heroes[e.target];
    if (h.revive) continue;
    const d = distance(e, h);
    e.yaw = Math.atan2(h.x - e.x, h.z - e.z);
    if (d < e.range * .91 && !e.wait) {
      e.followUp = false;
      e.chainStrike = e.boss && e.hp <= e.max / 2;
      e.wind = e.windMax = e.boss ? 98 : e.rogue ? 52 : 68;
    } else if (d > (e.caster ? 7 : 1.85)) {
      e.moving = true;
      const speed = (e.boss ? 2.35 : e.rogue ? 3.45 : 2.85) / 120;
      e.x += Math.sin(e.yaw) * speed;
      e.z += Math.cos(e.yaw) * speed;
    }
    for (const other of q.foes) {
      if (e === other) continue;
      const gap = distance(e, other);
      if (gap > 0 && gap < 1.45) {
        e.x += (e.x - other.x) * .025 / gap;
        e.z += (e.z - other.z) * .025 / gap;
      }
    }
    clamp(e);
  }
}
