import * as T from "./three.module.js";
import { clone } from "./utils/SkeletonUtils.js";
import { elevation, range } from "./world.js";
import { chests, complete, people } from "./adventure.js";

function place(scene, p) {
  const root = new T.Group();
  root.position.set(p.x, elevation(p.x, p.z), p.z);
  scene.add(root);
  return root;
}
const brass = new T.MeshStandardMaterial({
  color: 0xe7b967,
  roughness: .36,
  metalness: .55,
});
const oak = new T.MeshStandardMaterial({ color: 0x723326, roughness: .77 });
const iron = new T.MeshStandardMaterial({ color: 0x252632, metalness: .67 });
const cube = new T.BoxGeometry();
function plank(parent, mat, x, y, z, w, h, d) {
  const o = new T.Mesh(cube, mat);
  o.position.set(x, y, z);
  o.scale.set(w, h, d);
  o.castShadow = true;
  parent.add(o);
}
function chest(scene, c, glow) {
  const root = place(scene, c);
  root.rotation.y = -.23;
  const lid = new T.Group();
  lid.position.set(0, .63, -.42);
  root.add(lid);
  plank(root, oak, 0, .29, 0, 1.42, .64, .84);
  plank(root, iron, 0, .62, 0, 1.48, .08, .9);
  plank(lid, oak, 0, .155, .42, 1.45, .3, .87);
  for (const x of [-.53, .53]) {
    plank(root, brass, x, .31, 0, .094, .67, .9);
    plank(lid, brass, x, .16, .42, .108, .34, .917);
  }
  plank(root, brass, 0, .62, .47, .22, .24, .09);
  plank(root, iron, 0, .62, .52, .06, .12, .015);
  const light = new T.Sprite(
    new T.SpriteMaterial({
      map: glow,
      color: 0xffbc45,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  light.position.set(0, .92, 0);
  light.scale.set(2.5, 2.5, 1);
  root.add(light);
  let first = true;
  return (q, dt, calm) => {
    const opened = !!(q.opened & (1 << c.id));
    light.visible = !opened;
    const target = opened ? -1.74 : 0;
    lid.rotation.x = first || calm
      ? target
      : T.MathUtils.damp(lid.rotation.x, target, 12, dt);
    first = false;
  };
}
function nameplate(name) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 80;
  const g = canvas.getContext("2d");
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const label = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false }));
  label.position.y = 2.37;
  label.scale.set(2.45, .51, 1);
  let last;
  return {
    label,
    update(status) {
      if (last === status) return;
      last = status;
      g.clearRect(0, 0, 384, 80);
      g.fillStyle = "#11212ce8";
      g.beginPath();
      g.roundRect(0, 0, 384, 80, 18);
      g.fill();
      g.font = "bold 39px system-ui";
      g.fillStyle = status === 2 ? "#72ffcb" : "#ffde91";
      g.textAlign = "center";
      g.fillText(["！", "◇", "◆", "✓"][status] + " " + name, 192, 54);
      map.needsUpdate = true;
    },
  };
}

export function village(scene, glow) {
  const boxes = chests.map((c) => chest(scene, c, glow));
  const residents = people.map((p) => {
    const root = place(scene, p), tag = nameplate(p.name);
    root.add(tag.label);
    return { p, root, tag, model: p.id % 2 ? 0 : 1 };
  });
  return {
    load(g, model) {
      for (const r of residents) {
        if (r.model !== model) continue;
        const body = clone(g.scene);
        body.traverse((m) => {
          if (!m.isMesh) return;
          m.castShadow = true;
          m.material = m.material.clone();
          m.material.color.setHex(
            [0xa0ffe3, 0xffde92, 0x99ccff, 0xc3f7bd, 0xeab5ff][r.p.id],
          );
        });
        r.root.add(body);
        r.body = body;
        r.mixer = new T.AnimationMixer(body);
        r.mixer.clipAction(g.animations.find((a) => a.name === "Idle")).play();
      }
    },
    update(q, dt, calm) {
      for (const box of boxes) box(q, dt, calm);
      for (const { p, root, body, tag, mixer } of residents) {
        if (!body) continue;
        let closest = 48;
        root.visible = false;
        if (q.preview) continue;
        for (const h of q.heroes) {
          if (!h.active) continue;
          const d = range(p, h);
          if (d >= closest) continue;
          root.visible = true;
          closest = d;
          if (d < 10) body.rotation.y = Math.atan2(h.x - p.x, h.z - p.z);
        }
        if (!root.visible) continue;
        tag.label.visible = closest < 13;
        const stage = q.jobs[p.id];
        tag.update(stage === 2 ? 3 : stage === 1 && complete(q, p) ? 2 : stage);
        mixer.update(dt);
      }
    },
  };
}
