import { population, range, royalPost, sites } from "./world.js";

// Indices are permanent save IDs. Append entries rather than reordering them.
export const ranks = ["旅人", "精钢", "辉光", "赤曜", "王誓"];
export const gearNames = ["武器", "护甲", "护符"];
export const countBits = (mask) => {
  let count = 0;
  while (mask) {
    mask &= mask - 1;
    count++;
  }
  return count;
};
export const gearTitle = (slot, tier, id) =>
  ranks[tier] + (slot === 0 ? (id ? "法杖" : "长剑") : gearNames[slot]);
export const bonus = (slot, tier) =>
  ["攻击 +" + tier * 5, "减伤 " + tier * 2, "震波 +" + tier * 12][slot];

// NPCs, chests and their rewards are shared by the renderer and the simulation.
export const chests = [
  [-1.5, -6, 0, 1],
  [5, -25, 1, 1],
  [-4, -82, 2, 1],
  [32, -197, 1, 3],
  [124, -93, 0, 2],
  [199, 16, 2, 3],
  [78, 134, 1, 2],
  [-55, 189, 0, 3],
  [-158, 70, 2, 2],
  [-155, -106, 0, 3],
  [61, -48, 2, 2],
  [-87, 38, 0, 2],
  [44, 69, 1, 1],
  [140, 84, 1, 3],
  [-155, -5, 2, 3],
  [80, -159, 0, 3],
].map(([x, z, slot, tier], id) => ({ x, z, slot, tier, id }));

const kills = (q) => q.life.filter((hp) => hp === 0).length;
const visited = (q, site) =>
  Number(q.heroes.some((h) => h.active && (h.visited & (1 << site))));
export const people = [
  {
    name: "守藏人 · 伊芙",
    site: 0,
    title: "遗落的军备",
    goal: "开启两个宝箱",
    need: 2,
    line: "前院和北门外各有一只军备箱。带回箱底的印记吧。",
    value: (q) => countBits(q.opened),
    reward: [0, 2],
  },
  {
    name: "哨兵 · 凯恩",
    site: 1,
    title: "北境巡防",
    goal: "击败三个敌人",
    need: 3,
    line: "亡灵在沿路设伏。拿下三名敌人，我就把铠甲交给你。",
    value: kills,
    reward: [1, 3],
  },
  {
    name: "灯塔使 · 芙蕾",
    site: 4,
    title: "失落的航线",
    goal: "探访潮汐石阵",
    need: 1,
    line: "南岸的石阵曾为水手引航。替我去看看它还在不在。",
    value: (q) => visited(q, 6),
    reward: [2, 4],
  },
  {
    name: "风车匠 · 奥林",
    site: 5,
    title: "绘岛人",
    goal: "发现六处地标",
    need: 6,
    line: "我的地图还少几页。走遍六处地标，再回来找我。",
    value: (q) =>
      countBits(q.heroes.reduce((m, h) => m | (h.active ? h.visited : 0), 0)),
    reward: [1, 4],
  },
  {
    name: "观星者 · 诺瓦",
    site: 8,
    title: "落幕之王",
    goal: "击败霜冠王城的骸骨王",
    need: 1,
    line: "北方王城的亡灵仍在守望。结束那位国王的长夜吧。",
    value: (q) => Number(q.life[royalPost] === 0),
    reward: [0, 4],
  },
].map((p, id) => ({
  ...p,
  id,
  x: id ? sites[p.site].x + 3.4 : -3.35,
  z: id ? sites[p.site].z + 2.5 : 1,
}));

export function progress() {
  return {
    opened: 0,
    jobs: people.map(() => 0),
    life: Array(population).fill(-1),
    changes: 0,
  };
}
export const complete = (q, p) => p.value(q) >= p.need;
export function nearby(q, h) {
  if (h.revive) return;
  return people.find((p) => range(p, h) < 3.4) ??
    chests.find((c) => !(q.opened & (1 << c.id)) && range(c, h) < 3.2);
}

function message(h, text) {
  h.news = text;
  h.newsTime = 390;
  h.chime = (h.chime || 0) + 1;
}
export function earnXP(h) {
  if (++h.xp < 3) return;
  h.xp = 0;
  h.level++;
  h.talent++;
  h.ready = false;
  h.max += 12;
  if (!h.revive) h.hp = h.max;
}
function equipParty(q, slot, tier, source) {
  q.heroes.forEach((h, id) => {
    if (!h.active) return;
    const upgrade = tier > h.gear[slot];
    if (upgrade) h.gear[slot] = tier;
    else h.power++;
    message(
      h,
      source + " · " +
        (upgrade
          ? gearTitle(slot, tier, id) + "  " + bonus(slot, tier)
          : "分解为金晶 ◆ +1"),
    );
  });
  q.changes++;
}

export function interact(q, h) {
  const obj = nearby(q, h);
  if (!obj) return;
  if (!obj.name) {
    q.opened |= 1 << obj.id;
    equipParty(q, obj.slot, obj.tier, "开箱");
    return;
  }
  const stage = q.jobs[obj.id];
  if (stage === 0) {
    q.jobs[obj.id] = 1;
    q.changes++;
    message(h, obj.line);
  } else if (stage === 1 && complete(q, obj)) {
    q.jobs[obj.id] = 2;
    for (const ally of q.heroes) if (ally.active) earnXP(ally);
    equipParty(q, ...obj.reward, "完成「" + obj.title + "」");
  } else message(h, stage === 2 ? "多谢你的帮助，旅人。" : obj.line);
}

export function enemyDrop(e) {
  const type = e.boss || e.caster || e.slot % 2 === 0
    ? "gear"
    : e.slot % 4 === 1
    ? "heart"
    : "power";
  return {
    source: e.slot,
    x: e.x,
    z: e.z,
    type,
    slot: e.caster ? 2 : e.boss ? 0 : e.slot % 3,
    tier: e.boss ? 4 : Math.min(3, 1 + Math.floor(Math.hypot(e.x, e.z) / 68)),
  };
}
export function collect(q, h, d) {
  if (d.type === "gear") return equipParty(q, d.slot, d.tier, "拾取");
  else if (d.type === "heart") h.hp = Math.min(h.max, h.hp + 45);
  else h.power++;
  q.changes++;
}
