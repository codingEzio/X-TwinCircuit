import {
  bonus,
  chests,
  complete,
  countBits,
  gearTitle,
  nearby,
  people,
} from "./adventure.js";
import { range, sites } from "./world.js";

function goal(q, p) {
  if (complete(q, p)) return "回" + sites[p.site].name + "交付";
  return p.goal + (p.need > 1 ? " " + p.value(q) + "/" + p.need : "");
}
export function logbook(q, h, id, view, pad, seat) {
  const bookKey = pad ? "View" : seat ? "退格" : "Tab";
  const useKey = pad ? "A" : seat ? "Y" : "Z";
  const obj = nearby(q, h);
  let prompt = "";
  if (obj) {
    const action = !obj.name
      ? "开启宝箱"
      : !q.jobs[obj.id]
      ? "接取 · " + obj.title
      : q.jobs[obj.id] === 1 && complete(q, obj)
      ? "交付 · " + obj.title
      : "交谈 · " + obj.name;
    prompt = '<div class="offer">' + useKey + "　" + action + "</div>";
  }
  const news = h.newsTime ? '<div class="news">' + h.news + "</div>" : "";
  if (view.book) {
    const gear = h.gear.map((tier, slot) =>
      "<div>" + gearTitle(slot, tier, id) + "<em>" + bonus(slot, tier) +
      "</em></div>"
    ).join("");
    const jobs = people.map((p) => {
      const note = !q.jobs[p.id]
        ? sites[p.site].name + " · " + p.name
        : q.jobs[p.id] === 2
        ? "已交付"
        : goal(q, p);
      return "<div>" + p.title + "<em>" + note + "</em></div>";
    }).join("");
    return '<section class="logbook"><header>远行手记　Lv.' + h.level + " · " +
      h.xp + "/3 XP</header>" +
      gear + "<header>委托 " + q.jobs.filter((j) => j === 2).length + "/" +
      people.length + "　宝箱 " + countBits(q.opened) + "/" + chests.length +
      "</header>" +
      jobs + "<small>" + bookKey + " 收起　·　游戏继续运行</small></section>";
  }
  const job = people.find((p) => q.jobs[p.id] === 1 && complete(q, p)) ??
    people.find((p) => q.jobs[p.id] === 1);
  const clue = job ? goal(q, job) : "手记 · 任务与装备";
  let nearest = 38;
  for (const c of chests) {
    if (!(q.opened & (1 << c.id))) nearest = Math.min(nearest, range(h, c));
  }
  return '<div class="tracker">' + bookKey + "　" + clue +
    (nearest < 38 ? "<br>▣　附近宝箱 " + Math.round(nearest) + " m" : "") +
    '</div><div class="context">' + news + prompt + "</div>";
}
