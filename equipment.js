import * as T from "./three.module.js";
const gold = 0xc99557, steel = 0xcfe2ff, leather = 0x33243c, night = 0x242932;
function piece(parent, geo, color, x, y, z, lit = false) {
  const m = new T.Mesh(
    geo,
    lit ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({
      color,
      metalness: .36,
      roughness: .31,
      flatShading: true,
    }),
  );
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function bar(parent, color, w, h, d, x, y, z, lit = false) {
  return piece(parent, new T.BoxGeometry(w, h, d), color, x, y, z, lit);
}
function coin(parent, color, r, d, z) {
  const m = piece(parent, new T.CylinderGeometry(r, r, d, 36), color, 0, 0, z);
  m.rotation.x = Math.PI / 2;
  return m;
}
function shield(parent, mage) {
  const g = new T.Group();
  parent.add(g);
  coin(g, gold, .295, .045, 0);
  coin(g, leather, .277, .022, -.024);
  for (const sign of [-1, 1]) {
    bar(g, 0x593e2b, .04, .42, .02, .117 * sign, 0, -.04);
  }
  coin(g, night, .086, .052, -.042);
  coin(g, night, .266, .032, .036);
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * i / 6;
    piece(
      g,
      new T.IcosahedronGeometry(.012),
      gold,
      Math.cos(a) * .235,
      Math.sin(a) * .235,
      .06,
    );
  }
  coin(g, gold, .124, .024, .058);
  coin(g, night, .111, .024, .077);
  piece(
    g,
    new T.SphereGeometry(.092, 24, 12),
    mage ? 0x8a5ca1 : 0x8b8783,
    0,
    0,
    .076,
  ).scale.z = .65;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const ray = piece(
      g,
      new T.ConeGeometry(.021, .096, 5),
      gold,
      Math.sin(a) * .166,
      Math.cos(a) * .166,
      .056,
    );
    ray.rotation.z = -a;
  }
  return g;
}
function weapon(parent, mage) {
  const g = new T.Group();
  parent.add(g);
  piece(g, new T.CylinderGeometry(.023, .028, .42, 9), leather, 0, 0, 0);
  for (let i = 0; i < 5; i++) {
    piece(
      g,
      new T.CylinderGeometry(.034, .034, .013, 9),
      gold,
      0,
      i * .065 - .135,
      0,
    );
  }
  if (mage) {
    for (const side of [-1, 1]) {
      const prong = bar(g, gold, .025, .28, .025, side * .084, .315, 0);
      prong.rotation.z = -side * .4;
    }
    piece(g, new T.OctahedronGeometry(.11), 0xd698ff, 0, .46, 0, true);
    const halo = piece(
      g,
      new T.TorusGeometry(.157, .01, 6, 18),
      gold,
      0,
      .46,
      0,
    );
    halo.rotation.x = .38;
  } else {
    bar(g, gold, .41, .048, .066, 0, .19, 0);
    piece(g, new T.OctahedronGeometry(.064), 0x87312d, 0, .19, .04, true);
    const blade = piece(
      g,
      new T.CylinderGeometry(.048, .079, .69, 4),
      steel,
      0,
      .55,
      0,
    );
    blade.scale.z = .56;
    piece(g, new T.ConeGeometry(.048, .165, 4), steel, 0, .977, 0).scale.z =
      .56;
    bar(g, 0xffd375, .013, .55, .009, 0, .505, .042, true);
  }
  return g;
}
const finishes = [0xffd375, 0xc4e7ff, 0x72ffcf, 0xff8652, 0xffdb50];
export function finishWeapon(blade, tier) {
  if (!blade || blade.userData.tier === tier) return;
  blade.userData.tier = tier;
  for (const part of blade.children) {
    if (part.material.isMeshBasicMaterial) {
      part.material.color.setHex(finishes[tier]);
    }
  }
}
// Armor and weapon accessories follow the animated bones, including recoil.
export function equip(body, team) {
  body.updateMatrixWorld(true);
  function socket(name) {
    const bone = body.getObjectByName(name);
    if (!bone) return null;
    const g = new T.Group();
    bone.add(g);
    const size = bone.getWorldScale(new T.Vector3());
    g.scale.set(1 / size.x, 1 / size.y, 1 / size.z);
    return g;
  }
  if (team === 0) {
    const blade = weapon(socket("SwordGrip"), false);
    blade.scale.set(.73, .96, .7);
    const buckler = shield(socket("ShieldGrip"), false);
    buckler.position.set(.035, .035, .087);
    buckler.scale.setScalar(.93);
    return blade;
  }
}
export function overlay() {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(63, 1, .01, 8);
  const light = new T.DirectionalLight(0xffecd5, 2.8);
  light.position.set(-3, 4, 3);
  scene.add(light, new T.HemisphereLight(0xffffff, 0xadafff, 1.95));
  const kit = [false, true].map((mage) => {
    const g = new T.Group();
    scene.add(g);
    const blade = weapon(g, mage), guard = shield(g, mage);
    for (const part of [blade, guard]) {
      piece(part, new T.SphereGeometry(.091, 16, 10), night, 0, -.05, 0);
      for (let i = 0; i < 4; i++) {
        piece(
          part,
          new T.CapsuleGeometry(.021, .074, 4, 10),
          leather,
          0,
          -i * .035,
          .061,
        ).rotation.z = Math.PI / 2;
      }
      bar(part, gold, .147, .05, .16, 0, -.135, .025);
      const arm = piece(
        part,
        new T.CylinderGeometry(.074, .109, .49, 14),
        mage ? 0x481c64 : night,
        0,
        -.34,
        .145,
      );
      arm.rotation.x = -.54;
    }
    return { g, blade, guard };
  });
  const dash = new T.Group();
  scene.add(dash);
  bar(dash, 0x141e31, 4, .24, .25, 0, -.55, -.82);
  bar(dash, 0x4abfc4, 3, .011, .02, 0, -.424, -.745, true);
  piece(dash, new T.TorusGeometry(.20, .024, 10, 32), 0x192338, 0, -.35, -.61);
  for (const s of [-1, 1]) {
    const pillar = bar(dash, 0x172438, .059, 1.7, .11, s * .89, 0, -.97);
    pillar.rotation.z = s * .34;
    bar(dash, 0x232e40, .19, .036, .04, s * .10, -.35, -.61);
  }
  bar(dash, 0xd98a2c, .046, .046, .03, 0, -.35, -.58);
  function draw(renderer, aspect, id, h) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    dash.visible = !h;
    kit.forEach(({ g, blade, guard }, i) => {
      g.visible = !!h && i === id;
      if (!g.visible) return;
      finishWeapon(blade, h.gear[0]);
      const t = h.attack ? 1 - h.attack / h.duration : 0;
      const swing = Math.sin(Math.PI * t),
        strike = Math.sin(Math.PI * Math.min(1, t * 1.32));
      const x = Math.min(.45, aspect * .33);
      blade.position.set(
        x * (1 - 1.45 * strike),
        -.36 + .24 * swing,
        -.71 - .24 * strike,
      );
      blade.rotation.set(-.98 + .58 * swing, 0, -.26 + 1.36 * strike, "ZXY");
      if (h.attack && !i && h.combo === 2) {
        blade.position.set(
          x * (1 - .52 * strike),
          -.36 + .16 * strike,
          -.71 - .51 * strike,
        );
        blade.rotation.set(-.98 - .49 * strike, .25 * strike, -.26);
      } else if (h.attack && !i && h.combo === 3) {
        const drop = Math.max(0, Math.min(1, (t - .26) / .24));
        const rise = Math.sin(Math.min(1, t / .26) * Math.PI / 2) * (1 - drop);
        blade.position.set(
          x * (1 - .58 * swing),
          -.36 + .69 * rise,
          -.71 - .19 * swing,
        );
        blade.rotation.set(
          -.98 + .74 * rise - .44 * drop * (1 - t),
          0,
          -.26 + .36 * swing,
        );
      }
      guard.scale.setScalar(.78);
      guard.position.set(
        -x * (h.guard ? .66 : 1),
        h.guard ? -.20 : -.419,
        -.76,
      );
      guard.rotation.y = .43;
      guard.rotation.z = h.guard ? .11 : -.16;
      g.position.y = h.evade ? -.38 : 0;
    });
    renderer.clearDepth();
    renderer.render(scene, camera);
  }
  return draw;
}
