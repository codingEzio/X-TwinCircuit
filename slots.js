import { openSlot } from "./saves.js";
let journey = 1, saveTimer;
const $ = (selector) => document.querySelector(selector);
const preferences = "twin-circuit/selection";
try {
  const choice = JSON.parse(localStorage.getItem(preferences));
  if ([1, 2, 3].includes(choice?.journey)) {
    journey = choice.journey;
    $("#mage").checked = choice.mage === true;
  }
} catch { /* The active save displays storage errors. */ }
export function refreshSlots(startAdventure = true) {
  $("#journey").hidden = !startAdventure;
  $("#journey").textContent = "旅程 " + journey + " / 3　↻";
  const solo = $("#mage").checked ? 1 : 0;
  for (
    const [id, ids, title, suffix] of [["solo", [solo], "单人出发", "↗"], [
      "local",
      [0, 1],
      "同机双人",
      "分屏 ↗",
    ], ["host", [0, 1], "创建局域网房间", "＋"]]
  ) {
    const slot = startAdventure ? getSlot(id, ids) : null;
    const button = $("#" + id);
    button.firstChild.nodeValue = title;
    button.querySelector("span").textContent = slot?.data
      ? "继续 · Lv." + slot.data.heroes[ids[0]].level
      : slot?.blocked
      ? "存档不可用"
      : suffix;
  }
}
export function getSlot(id, ids) {
  return openSlot(journey + "/" + id + "/" + ids.join("-"), ids);
}
function selectSlot() {
  try {
    localStorage.setItem(
      preferences,
      JSON.stringify({ journey, mage: $("#mage").checked }),
    );
  } catch { /* handled by openSlot */ }
  refreshSlots();
}
export function changeJourney(direction) {
  journey = (journey - 1 + direction + 3) % 3 + 1;
  selectSlot();
}
$("#journey").onclick = () => changeJourney(1);
$("#mage").onchange = selectSlot;
export function reportSave(text) {
  const node = $("#saveState");
  clearTimeout(saveTimer);
  node.textContent = text;
  node.hidden = !text;
  if (["已自动保存", "已恢复上一次存档", "进度由房主保存"].includes(text)) {
    saveTimer = setTimeout(() => node.hidden = true, 1400);
  }
}
