import { changeJourney, getSlot, refreshSlots, reportSave } from "./slots.js";
import { restore } from "./saves.js";
import { nearby } from "./adventure.js";
import { bindTrackpad, center, freshView, lock, updateView } from "./camera.js";
import { Buttons, menuPad } from "./controller.js";
import { panels, updateHud } from "./hud.js";
import { enableAudio, feedback } from "./feedback.js";
import { advance, race, step } from "./physics.js";
import { input, Pads, roomCode, tapSlots } from "./input.js";
import { graphics } from "./scene.js";
const $ = (selector) => document.querySelector(selector);
let draw;
try {
  draw = graphics($("canvas"));
} catch (e) {
  $("#error").textContent = "3D 启动失败，请刷新重试。" + e.message;
  throw e;
}
const buffered = new Set(),
  taps = new Set(),
  keys = new Set(),
  pads = new Pads();
let state = race(),
  views = [],
  connection = null,
  seat = 0,
  lan = "",
  lastSend = 0,
  snapshots = [];
let ratio = Math.min(devicePixelRatio, 1.5),
  last = performance.now(),
  since = last,
  frames = 0,
  dirty = true;
fetch("/lan").then((r) => r.json()).then((address) => {
  lan = address;
  if (connection) {
    $("#share").textContent = "另一台电脑打开 " + (lan || location.origin) +
      " 输入房间号";
  }
});

let startAdventure = true;
let save = null;
function autosave(force = false) {
  if (!save || !views.length) return;
  // Never persist an interpolated or filtered guest frame.
  const q = connection ? snapshots.at(-1)?.state.quest : state.quest;
  const note = save.write(q, performance.now(), force);
  if (
    note &&
    (force || note !== "已自动保存" || q.changes !== save.shown || save.failed)
  ) {
    save.failed = note !== "已自动保存";
    reportSave(note);
    save.shown = q.changes;
  }
}
addEventListener("pagehide", () => autosave(true));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) autosave(true);
});
addEventListener("storage", () => {
  if (!views.length) refreshSlots(startAdventure);
});
const cameras = [freshView(), freshView()];
const buttons = [new Buttons(), new Buttons()];
let respond = feedback();
function toggleView(i) {
  const v = cameras[i];
  v.first = !v.first;
  v.pitch = 0;
}
const clearDrag = bindTrackpad(
  $("canvas"),
  cameras,
  () => startAdventure ? views.length : 0,
  keys,
  taps,
);
function aimKey(i, reset) {
  const hero = state.quest.heroes[views[i]];
  if (!hero?.active) return;
  if (reset) center(cameras[i], hero);
  else lock(cameras[i], hero, state.quest.foes);
}
function choose(value) {
  startAdventure = value;
  refreshSlots(startAdventure);
  $("#adventure").setAttribute("aria-pressed", String(value));
  $("#race").setAttribute("aria-pressed", String(!value));
  state.quest.heroes[0].active = value;
  state.quest.preview = false;
  $("#class").hidden = !value;
  dirty = true;
}
$("#adventure").onclick = () => choose(true);
$("#race").onclick = () => choose(false);
choose(true);
function play(ids) {
  respond = feedback();
  cameras[0] = freshView();
  cameras[1] = freshView();
  for (const b of buttons) {
    b.released = false;
    b.exitSince = null;
  }
  clearDrag();
  if (!connection) {
    state = race(startAdventure ? "rpg" : "race", ids);
    save = startAdventure
      ? getSlot(ids.length === 1 ? "solo" : "local", ids)
      : null;
    if (save?.data) restore(state, save.data);
  }
  if (save?.data) {
    ids.forEach((id, i) => cameras[i].yaw = Math.PI - save.data.heroes[id].yaw);
  }
  reportSave(
    save?.warning ||
      (connection && seat === 1 && startAdventure ? "进度由房主保存" : ""),
  );
  document.activeElement?.blur();

  views = ids;
  document.body.classList.remove("trackpad");
  $("main").hidden = true;
  $("#hud").hidden = $("nav").hidden = false;
  panels[1].hidden = ids.length === 1;
  last = since = performance.now();
  frames = 0;
  $("output").textContent = "…";
  buffered.clear();
  taps.clear();
  keys.clear();
}
function leave(message = "") {
  autosave(true);
  save = null;
  reportSave("");
  const socket = connection;
  connection = null;
  socket?.close();
  views = [];
  document.body.classList.remove("trackpad");
  clearDrag();
  snapshots = [];
  state = race();
  choose(startAdventure);
  dirty = true;
  buffered.clear();
  taps.clear();
  keys.clear();
  $("main").hidden = $("section").hidden = false;
  $("article").hidden = $("#hud").hidden = $("nav").hidden = true;
  $("#error").textContent = message;
}
function online(code) {
  if (connection) return;
  $("article").hidden = false;
  $("section").hidden = true;
  $("strong").textContent = "连接中…";
  $("#share").textContent = $("#error").textContent = "";
  save = !code && startAdventure ? getSlot("host", [0, 1]) : null;

  const ws = connection = new WebSocket(
    location.origin.replace(/^http/, "ws") + "/socket" +
      (code ? "?room=" + code : "?mode=" + (startAdventure ? "rpg" : "race") +
        (save?.data ? "&resume=1" : "")),
  );
  ws.onopen = () => {
    if (connection === ws && save?.data) ws.send(JSON.stringify(save.data));
  };
  const timer = setTimeout(() => {
    if (connection === ws && ws.readyState !== 1) leave("连接超时，请重试");
  }, 8000);
  ws.onclose = () => {
    clearTimeout(timer);
    if (ws === connection) leave("连接已断开，请重新加入");
  };
  ws.onmessage = (e) => {
    if (ws !== connection) return;
    const msg = JSON.parse(e.data);
    if (msg.error) return leave(msg.error);
    if (msg.code) {
      seat = msg.seat;
      startAdventure = msg.mode === "rpg";
      $("strong").textContent = msg.code;
      $("#share").textContent = "另一台电脑打开 " + (lan || location.origin) +
        " 输入房间号";
    } else if (msg.state) {
      if (!views.length) play([seat]);
      snapshots.push({ ...msg, at: performance.now() });
      if (snapshots.length > 8) snapshots.shift();
    }
  };
}
for (const selector of ["#solo", "#host", "#local", "form button"]) {
  $(selector).addEventListener("click", enableAudio);
}
$("#solo").onclick = () => {
  play([startAdventure && $("#mage").checked ? 1 : 0]);
};
$("#local").onclick = () => {
  play([0, 1]);
};
$("#host").onclick = () => online("");
$("form").onsubmit = (e) => {
  e.preventDefault();
  online(roomCode(e.currentTarget));
};
$("#cancel").onclick = $("#leave").onclick = () => leave();
$("#full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
document.onfullscreenchange = () =>
  $("#full").textContent = document.fullscreenElement ? "还原" : "全屏";
// Keep the pointer tools outside the frequently refreshed combat HUD.
const tools = $("#actions");
const soundButton = $("#sound");
soundButton.onclick = enableAudio;
function showTools() {
  if (views.length === 1 && startAdventure) {
    document.body.classList.add("trackpad");
  }
}
$("canvas").addEventListener("pointermove", showTools);
$("canvas").addEventListener("wheel", showTools, { passive: true });
tools.onclick = (e) => {
  const action = e.target.dataset.action;
  if (!action) return;
  if (action === "lock") aimKey(0, false);
  else if (action === "book") cameras[0].book = !cameras[0].book;
  else if (action === "view") toggleView(0);
  else taps.add(action);
};
globalThis.addEventListener("pointerdown", enableAudio, { once: true });
globalThis.addEventListener("keydown", enableAudio, { once: true });
onkeydown = (e) => {
  document.body.classList.remove("trackpad");
  if (views.length) {
    if (!e.repeat) {
      if (
        [
          "Digit1",
          "Digit2",
          "KeyN",
          "KeyM",
          "KeyR",
          "Slash",
          "Space",
          "ShiftRight",
          "KeyC",
          "KeyH",
          "KeyV",
          "KeyZ",
          "KeyY",
          "KeyP",
          "KeyQ",
          "KeyE",
          "Period",
          "Comma",
        ].includes(
          e.code,
        )
      ) taps.add(e.code);
      if (startAdventure && (e.code === "Tab" || e.code === "Backspace")) {
        const i = e.code === "Tab" ? 0 : 1;
        if (i < views.length) cameras[i].book = !cameras[i].book;
      }
      if (e.code === "KeyT" || e.code === "KeyG") aimKey(0, e.code === "KeyG");
      if (e.code === "KeyU" || e.code === "KeyO") aimKey(1, e.code === "KeyO");
      if (e.code === "KeyF") toggleView(0);
      if (e.code === "Enter" && views.length === 2) toggleView(1);
    }
    keys.add(e.code);
    if (
      e.code === "Tab" || e.code === "Backspace" || e.code === "Space" ||
      e.code === "Enter" || e.code.startsWith("Arrow")
    ) e.preventDefault();
  }
};
onkeyup = (e) => keys.delete(e.code);
onblur = () => {
  clearDrag();
  buffered.clear();
  taps.clear();
  keys.clear();
};
onresize = () => dirty = true;
function networkFrame(now, control) {
  if (
    connection.readyState === 1 && now - lastSend > 12 &&
    connection.bufferedAmount < 1024
  ) {
    connection.send(JSON.stringify(control));
    lastSend = now;
    buffered.clear();
    taps.clear();
  }
  const latest = snapshots.at(-1);
  if (now - latest.at > 5000) return leave("收不到赛况，请重新加入");
  const target = latest.state.ticks + (now - latest.at - 34) / 1000 / step;
  let a = snapshots[0], b = latest;
  for (const s of snapshots) {
    if (s.state.ticks <= target) a = s;
    else {
      b = s;
      break;
    }
  }
  const f = Math.max(
    0,
    Math.min(
      1,
      (target - a.state.ticks) / Math.max(1, b.state.ticks - a.state.ticks),
    ),
  );
  state = structuredClone(a.state);
  state.quest.heroes.forEach((h, i) => {
    const next = b.state.quest.heroes[i];
    if (h.active && next.active) {
      for (const k of ["x", "z", "height"]) h[k] += (next[k] - h[k]) * f;
    }
  });
  for (const enemy of state.quest.foes) {
    const next = b.state.quest.foes.find((e) => e.slot === enemy.slot);
    if (next) {
      for (const k of ["x", "z"]) enemy[k] += (next[k] - enemy[k]) * f;
    }
  }
  state.cars.forEach((c, i) => {
    for (const k of ["x", "z", "yaw", "v"]) {
      c[k] += (b.state.cars[i][k] - c[k]) * f;
    }
  });
}
let lastMenu = 0;
function frame(now) {
  const elapsed = Math.max(0, (now - last) / 1000);
  last = now;
  let list = [];
  try {
    list = navigator.getGamepads?.() || [];
  } catch { /* keyboards remain available */ }
  const active = pads.read(list);
  const edges = buttons.map((b, i) =>
    b.sample(document.hidden ? null : active[i], !views.length)
  );
  if (
    !document.hidden && views.length &&
    views.some((_, i) => buttons[i].exitHeld(active[i], now))
  ) {
    leave();
    requestAnimationFrame(frame);
    return;
  }

  if (!views.length) {
    const menuSeat = active[0] ? 0 : 1;
    if (active[menuSeat] && buttons[menuSeat].previous) {
      menuPad(edges[menuSeat], !!connection, startAdventure, changeJourney);
    }
    const status =
      document.activeElement === document.querySelector("form input") &&
        active[menuSeat]
        ? "↑↓ 改数字 · → 下一位 · ← 删除 · B 返回"
        : navigator.getGamepads
        ? "手柄 " + active.filter(Boolean).length + " / 2　·　按手柄任意键识别"
        : "浏览器未开放手柄，请用键盘或在主机打开 localhost";
    if ($("#pads").textContent !== status) $("#pads").textContent = status;
    if (
      !views.length &&
      (dirty || (startAdventure && !document.hidden && now - lastMenu > 50))
    ) {
      lastMenu = now;
      if (startAdventure) {
        state.quest.time = Math.floor(now * .12);
        state.quest.preview = true;
        state.quest.heroes[0].yaw = .19;
        state.quest.heroes[1].active = true;
        state.quest.heroes[1].yaw = -.3;
      }
      draw(state, [0], ratio);
      dirty = false;
    }
  } else {
    const sampled = taps.size ? new Set([...keys, ...taps]) : keys;
    const controls = views.map((id, i) => {
      const pad = document.hidden ? null : active[i],
        pressed = edges[i],
        view = cameras[i];
      if (pressed(3)) toggleView(i);
      if (buttons[i].previous || pad?.axes.some((v) => Math.abs(v) > .22)) {
        document.body.classList.remove("trackpad");
      }
      const hero = state.quest.heroes[id];
      if (hero.active) {
        if (pressed(10)) view.sprint = !view.sprint;
        if (pressed(15)) aimKey(i, false);
        if (pressed(14)) aimKey(i, true);
        view.suppressJump = !buttons[i].released;
        if (pressed(8)) view.book = !view.book;
        if (!pad?.buttons[0]?.pressed) view.contextUse = false;
        if (pressed(0) && !view.suppressJump) {
          view.contextUse = !!nearby(state.quest, hero);
        }
        updateView(
          view,
          pad,
          keys,
          !!i,
          Math.min(elapsed, .1),
          hero,
          state.quest.foes,
        );
      }
      return input(pad, sampled, i === 1, startAdventure, view.yaw, view);
    });
    if (views.length === 1 && !connection) {
      controls[views[0]] = controls[0];
      controls[1 - views[0]] = [0, 0, 0, 0, 0, 0, 0, 0];
    }
    if (connection) {
      for (const k of tapSlots) {
        if (k < controls[0].length && controls[0][k] > .5) buffered.add(k);
        if (buffered.has(k)) controls[0][k] = 1;
      }
      networkFrame(now, controls[0]);
    } else {
      const tick = state.ticks;
      advance(state, controls, elapsed);
      if (state.ticks !== tick) {
        buffered.clear();
        taps.clear();
      }
    }
    if (views.length) {
      autosave();
      draw(state, views, ratio, cameras);
      updateHud(state, views, active, cameras, !!connection, respond);
      frames++;
      if (now - since > 1000) {
        const fps = Math.round(frames * 1000 / (now - since));
        $("output").textContent = fps + " FPS";
        if (fps >= 25 && fps < 52) ratio = Math.max(.65, ratio - .15);
        else if (fps >= 59) {
          ratio = Math.min(devicePixelRatio, 1.5, ratio + .05);
        }
        frames = 0;
        since = now;
      }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
