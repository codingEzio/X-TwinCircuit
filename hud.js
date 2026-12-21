import { logbook } from "./journal.js";
import { compass } from "./compass.js";
import { sites } from "./world.js";
import { length, step, track } from "./physics.js";
export const panels = [...document.querySelectorAll("aside")];
const messages = panels.map((p) =>
  p.appendChild(document.createElement("div"))
);
const maps = panels.map(compass);
const map = document.querySelector("#map");
const dots = map.querySelectorAll("i");
const lockButton = document.querySelector('[data-action="lock"]');
const upgrades = document.querySelector(".upgrades");
const lastPanel = ["", ""];
function showPanel(i, html) {
  if (lastPanel[i] === html) return;
  messages[i].innerHTML = html;
  lastPanel[i] = html;
}
export function updateHud(state, views, active, cameras, connection, respond) {
  const rpg = state.mode === "rpg";
  if (map.hidden !== rpg) map.hidden = rpg;
  views.forEach((id, i) => {
    const q = state.quest,
      h = q.heroes[id],
      pad = active[i],
      toggle = pad ? "Y" : i ? "回车" : "F";
    const player = (!connection && views.length === 1)
      ? "单人"
      : "P" + (id + 1);
    const skill = pad ? "RB" : i ? "." : "E",
      dash = pad ? "LB" : i ? "," : "Q",
      attack = pad ? "X" : i ? "右 Shift" : "空格";
    const camera = cameras[i].first ? "第一人称" : "第三人称";
    if (panels[i].dataset.view !== camera) panels[i].dataset.view = camera;
    panels[i].classList.toggle("quest", h.active);
    panels[i].classList.toggle("hurt", h.hit > 0 && h.active);
    if (h.active) {
      respond(h, id, pad, views.length === 2 ? (i ? .48 : -.48) : 0);
      if (!i) {
        const locked = String(cameras[0].target !== null);
        if (lockButton.getAttribute("aria-pressed") !== locked) {
          lockButton.setAttribute("aria-pressed", locked);
        }
        if (upgrades.hidden === !!h.talent) upgrades.hidden = !h.talent;
      }
      const mode = cameras[i].target !== null
        ? "锁定"
        : h.sprinting
        ? "冲刺"
        : "自由";
      const extra = pad
        ? "A 跳 · LS 跑 · → 锁 · RT 重击"
        : i
        ? "H 跳 · U 锁 · P 重击"
        : "C 跳 · Shift 跑 · T 锁 · V 重击";
      const guard = pad ? "LT" : i ? "/" : "R";
      const status = h.breakTime ? "破防" : h.impact
        ? ({
          strike: (({ counter: "弹反追击 ", kill: "击杀 ", heavy: "重击 " })[
            h.weight
          ] || "✦ ") + h.amount,
          parry: "弹反 · 追击双倍",
          block: "格挡",
          hurt: "受击",
          break: "破防",
        })[h.effect]
        : h.guard
        ? "防御"
        : h.evade
        ? "翻滚"
        : "";
      const event = h.revive
        ? "复活 " + Math.ceil(h.revive / 120)
        : h.notice
        ? "发现 " + sites[h.checkpoint].name + " · 生命 +5"
        : "";
      const title = maps[i](q, id, cameras[i]);
      const talent = h.talent
        ? '<div class="perk">升级 · 选一项<br>' +
          (pad ? "↑" : i ? "N" : "1") + " 攻击 +9　" +
          (pad ? "↓" : i ? "M" : "2") + " 生命 +28</div>"
        : "";
      const html = '<div class="stats">' + player + " " +
        (id ? "法师" : "骑士") + "　Lv." + h.level + "　◆ " + h.power +
        '<br><meter max="' + h.max + '" value="' + h.hp + '"></meter> ' +
        h.hp + ' HP<br><meter class="mana" max="100" value="' +
        Math.floor(h.mana) + '"></meter> ' + Math.floor(h.mana) +
        ' MP<br><meter class="energy" max="100" value="' +
        Math.floor(h.stamina) + '"></meter> ' + Math.ceil(h.stamina) +
        ' 体力</div><div class="region">' + title + "</div>" + talent +
        logbook(q, h, id, cameras[i], pad, i) + "<strong>" + event +
        '</strong><div class="reticle">＋</div><div class="impact">' +
        status + '</div><div class="guide">' + toggle + " " + camera +
        " · " + mode +
        "　" + guard + " 格挡　" + attack +
        " 攻击<br>" +
        (skill + " 震波 " + (h.mana >= 50 ? "✓" : "50 MP") + "　" +
          dash + " 翻滚 " + (h.dash ? "…" : "✓")) +
        "<br>" + extra +
        "</div>";
      showPanel(i, html);
      return;
    }
    const c = state.cars[id], other = state.cars[1 - id];
    const wrong = Math.cos(c.yaw - track(c.d)[2]) < -.35 && c.v > 1;
    const msg = c.finish
      ? (other.finish && other.finish === c.finish
        ? "平局"
        : !other.finish || c.finish < other.finish
        ? "胜利！"
        : "完赛") + " " + c.finish.toFixed(2) + "s"
      : state.ticks <= 0
      ? Math.max(1, Math.ceil(-state.ticks * step))
      : state.ticks < 90
      ? "GO!"
      : wrong
      ? "逆行"
      : "";
    const html = player + "　" +
      Math.min(3, 1 + Math.floor(Math.max(0, c.progress) / length)) +
      " / 3 圈　" + toggle + " " + camera + "　" + skill + " 氮气 ×" +
      Math.floor(h.nitro) + '<div class="drive">' +
      (pad ? "RT 加速 · LT 刹车" : i ? "方向键驾驶" : "WASD 驾驶") +
      "</div><strong>" + msg +
      "</strong><b>" + Math.round(Math.abs(c.v) * 3.6) +
      " <small>KM/H</small></b>";
    showPanel(i, html);
  });
  if (!rpg) {
    state.cars.forEach((c, i) => {
      const dot = dots[i];
      dot.style.transform = "translate(" + ((c.x + 47) * .34) + "px," +
        ((c.z + 193) * .34) + "px)";
    });
  }
}
