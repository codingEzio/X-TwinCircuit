import { coast, range, roads, sites } from "./world.js";

// Keep the north-up map outside the frequently replaced status text.
export function compass(panel) {
  const map = document.createElement("canvas");
  map.className = "compass";
  map.setAttribute(
    "aria-label",
    "北向地图 · 金色未探索 · 青色已探索 · 红色敌人",
  );
  map.width = map.height = 288;
  panel.append(map);
  const g = map.getContext("2d");
  g.translate(144, 144);
  g.scale(.54, .54);
  function dot(p, color, r) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(p.x, p.z, r, 0, Math.PI * 2);
    g.fill();
  }
  return (q, id, view) => {
    const h = q.heroes[id], ally = q.heroes[1 - id];
    g.clearRect(-268, -268, 536, 536);
    dot(sites[0], "#0d222ede", 266);
    dot(sites[0], "#324946", coast);
    g.strokeStyle = "#adac8d";
    g.lineWidth = 4;
    g.beginPath();
    for (const [a, b] of roads) {
      g.moveTo(sites[a].x, sites[a].z);
      g.lineTo(sites[b].x, sites[b].z);
    }
    g.stroke();
    let nearby = 0;
    for (const [i, p] of sites.entries()) {
      if (range(h, p) < range(h, sites[nearby])) nearby = i;
      const found = h.visited & (1 << i);
      g.save();
      g.translate(p.x, p.z);
      g.rotate(Math.PI / 4);
      g.fillStyle = found ? "#69dbca" : "#ffd477";
      g.fillRect(-12, -12, 24, 24);
      g.restore();
    }
    for (const e of q.foes) {
      if (range(e, h) < 46) dot(e, "#ff6758", e.boss ? 15 : 9);
    }
    if (ally.active) dot(ally, "#82c9ff", 14);
    g.fillStyle = "#ffffff";
    g.font = "bold 46px sans-serif";
    g.textAlign = "center";
    g.fillText("N", 0, -207);
    g.save();
    g.translate(h.x, h.z);
    g.rotate(view.yaw);
    g.lineWidth = 6;
    g.strokeStyle = "#0d222e";
    g.beginPath();
    g.moveTo(0, -33);
    g.lineTo(19, 21);
    g.lineTo(0, 12);
    g.lineTo(-19, 21);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
    const alert = q.foes.filter((e) => e.target === id);
    const king = alert.find((e) => e.boss);
    const found = sites.filter((_, i) => h.visited & (1 << i)).length;
    const label = king
      ? "骸骨王 " + Math.ceil(100 * king.hp / king.max) + "%"
      : alert.length
      ? "交战 ×" + alert.length + " · 可撤离"
      : "探索 " + found + "/" + sites.length;
    const meters = Math.round(range(h, sites[nearby]));
    return sites[nearby].name + (meters > 6 ? " " + meters + "m" : "") + "　" +
      label;
  };
}
