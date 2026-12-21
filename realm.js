import { village } from "./village.js";
import { elevation, patrols, population, range } from "./world.js";
import { island } from "./island.js";
import { abbey, halo } from "./abbey.js";
import { equip, finishWeapon } from "./equipment.js";
import * as T from "./three.module.js";
import { GLTFLoader } from "./loaders/GLTFLoader.js";
import { clone } from "./utils/SkeletonUtils.js";
const tau = 2 * Math.PI;
const amber = 0xffb344, ice = 0x51eaff, red = 0xff3f59;
function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, mat);
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
const flat = (color, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    opacity,
    transparent: opacity < 1,
    depthWrite: opacity === 1,
    side: T.DoubleSide,
  });
function ring(parent, color, r, w, opacity = 1) {
  const m = mesh(
    parent,
    new T.RingGeometry(r - w, r, 48),
    flat(color, opacity),
    0,
    .04,
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}
const glow = halo();
function actor(scene, team) {
  const root = new T.Group(), model = new T.Group();
  scene.add(root);
  const pivot = new T.Group(), roll = new T.Group();
  root.add(pivot);
  pivot.add(roll);
  roll.add(model);
  roll.position.y = .85;
  model.position.y = -.85;
  const color = [amber, ice, red][team];
  const shadow = mesh(
    root,
    new T.PlaneGeometry(2.1, 1.55),
    new T.MeshBasicMaterial({
      color: 0x03040a,
      map: glow,
      transparent: true,
      opacity: .88,
      depthWrite: false,
    }),
    0,
    .047,
  );
  shadow.rotation.x = -Math.PI / 2;
  const marker = ring(root, color, .79, .022, .52);
  marker.position.y = .06;
  const placeholder = mesh(
    model,
    new T.CapsuleGeometry(.39, .75),
    new T.MeshStandardMaterial({ color }),
    0,
    .8,
  );
  const bar = mesh(
    root,
    new T.PlaneGeometry(1.5, .12),
    flat(0x1c1c39),
    0,
    2.33,
  );
  bar.rotation.x = -.77;
  const fill = mesh(
    bar,
    new T.PlaneGeometry(1.45, .084),
    flat(color),
    0,
    0,
    .01,
  );
  const pulse = ring(root, color, 1, .11, .85),
    warning = ring(root, red, 1, .022, .75),
    timer = ring(root, 0xffb25e, 1, .018, .9);
  pulse.position.y = .085;
  warning.position.y = .07;
  const slash = mesh(
    root,
    new T.RingGeometry(2.15, 2.31, 48, 1, -1.13, 2.26),
    flat(color, .68),
    0,
    .7,
  );
  slash.rotation.order = "YXZ";
  slash.material.blending = T.AdditiveBlending;
  const beam = mesh(root, new T.BoxGeometry(.13, .13, 1), flat(ice, .9), 0, 1);
  const crown = new T.Sprite(
    new T.SpriteMaterial({
      map: glow,
      color: amber,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  crown.position.set(0, 1.31, 0);
  root.add(crown);
  crown.scale.set(1.36, 1.8, 1);

  const ward = team === 1
    ? mesh(
      pivot,
      new T.IcosahedronGeometry(.55, 2),
      new T.MeshBasicMaterial({
        color: 0xd5a5ff,
        transparent: true,
        opacity: .46,
        wireframe: true,
        depthWrite: false,
      }),
      .08,
      1.18,
      .62,
    )
    : null;
  if (ward) ward.scale.z = .26;
  let mixer, actions, current, lastAttack = -1;
  const materials = [];
  let diadem, blade;

  function load(gltf) {
    const body = clone(gltf.scene);
    body.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = true;
      m.frustumCulled = false;
      m.material = m.material.clone();
      m.material.metalness = team === 2 ? .23 : .38;
      m.material.roughness = .86;
      materials.push(m.material);
    });
    if (team !== 2) blade = equip(body, team);
    else if (body.getObjectByName("Revenant")) {
      const head = body.getObjectByName("Head");
      diadem = new T.Group();
      head.add(diadem);
      const bronze = new T.MeshStandardMaterial({
        color: 0xc79646,
        roughness: .36,
        metalness: .62,
      });
      mesh(
        diadem,
        new T.CylinderGeometry(.149, .136, .069, 16),
        bronze,
        0,
        .228,
        0,
      );
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI * .25;
        mesh(
          diadem,
          new T.ConeGeometry(.049, i % 2 ? .17 : .3, 5),
          bronze,
          .134 * Math.sin(a),
          .311,
          .134 * Math.cos(a),
        );
      }
    }
    model.add(body);
    model.remove(placeholder);
    mixer = new T.AnimationMixer(body);
    actions = Object.fromEntries(
      gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]),
    );
  }
  function update(c, dt) {
    root.visible = !!c && (team === 2 || c.active);
    if (!root.visible) return;
    if (blade) finishWeapon(blade, c.gear[0]);
    if (diadem) diadem.visible = !!c.boss;
    root.userData.slot = c.slot;
    root.userData.fallen = !!c.life;
    root.position.set(
      c.x,
      elevation(c.x, c.z) + .01 -
        (c.life ? Math.max(0, 38 - c.life) * .027 : 0),
      c.z,
    );
    marker.visible = !c.life;
    shadow.visible = !c.life || c.life > 28;

    root.scale.setScalar(c.boss ? 1.68 : c.rogue ? .93 : team === 2 ? 1.12 : 1);
    pivot.rotation.y = c.yaw;
    if (ward) ward.visible = !!c.guard;
    const tumble = c.evade ? 1 - c.evade / 56 : 0;
    roll.rotation.x = tumble * tau;
    roll.position.y = (c.height || 0) + .85 - .16 * Math.sin(tumble * Math.PI);

    shadow.material.opacity = .88 / (1 + (c.height || 0));
    const attacking = c.attack > 0 || c.wind > 0;
    const combo = [
      "1H_Melee_Attack_Slice_Horizontal",
      "1H_Melee_Attack_Stab",
      "1H_Melee_Attack_Chop",
    ];
    const enemySwing = c.caster
      ? "Invoke"
      : c.rogue || c.followUp
      ? "Slash"
      : "Cleave";
    const action = team === 2
      ? (c.life
        ? "Collapse"
        : c.hit && !c.freeze && !(c.boss && c.wind)
        ? "Stagger"
        : c.wind || c.recovery || c.casting
        ? enemySwing
        : c.moving
        ? "Advance"
        : "Idle")
      : c.revive
      ? "Death_A"
      : c.evade
      ? "Dodge_Forward"
      : c.guard
      ? (c.impact > 14 && ["block", "parry"].includes(c.effect)
        ? "Block_Hit"
        : "Blocking")
      : c.hit && !c.attack
      ? "Hit_A"
      : attacking
      ? (team === 1 ? "Spellcast_Shoot" : combo[(c.combo || 1) - 1])
      : c.pulse
      ? "Spellcast_Raise"
      : c.height > 0
      ? "Dodge_Forward"
      : c.moving
      ? (Math.abs(c.strafe) > .6
        ? (c.strafe > 0 ? "Running_Strafe_Right" : "Running_Strafe_Left")
        : c.forward > 0
        ? "Walking_Backwards"
        : "Running_A")
      : "Idle";
    if (mixer && !(team === 2 && c.freeze && current)) {
      const next = actions[action];
      if (current !== next || lastAttack !== c.serialAttack) {
        if (current !== next) current?.fadeOut(.065);
        next.reset().fadeIn(.065).play();
        if (team === 2) next.paused = true;
        else if (c.revive) {
          next.setLoop(T.LoopOnce, 1);
          next.clampWhenFinished = true;
        } else if (attacking) {
          next.setDuration(c.duration ? c.duration / 120 : c.boss ? .82 : .57);
        } else if (c.evade) next.setDuration(56 / 120);
        current = next;
        lastAttack = c.serialAttack;
      }
      // Anchor contacts and the tuck pose to the same ticks as damage and
      // invulnerability, including when a network snapshot skips the wind-up.
      if (team !== 2 && !c.revive && (c.attack || c.evade)) {
        next.paused = true;
        next.time = (c.evade ? 56 - c.evade : c.duration - c.attack) / 120;
      }
      if (team === 2) {
        const length = next.getClip().duration;
        next.time = Math.min(
          length - .0001,
          Math.max(
            0,
            c.life
              ? (126 - c.life) / 120
              : action === "Stagger"
              ? Math.max(.045, (c.hitMax - c.hit) / 105)
              : c.wind
              ? .72 * (1 - c.wind / (c.windMax || 68))
              : c.recovery
              ? 1 - .28 * c.recovery / 26
              : c.casting
              ? .9 * (1 - c.casting / 112)
              : next.time + (c.freeze ? 0 : dt * (c.rogue ? 1.35 : 1)),
          ),
        );
        if (
          (action === "Advance" || action === "Idle") &&
          next.time >= length - .00011
        ) next.time = 0;
      }
      if (team !== 2 && action === "Dodge_Forward" && c.height) {
        next.paused = true;
        next.time = .062 + Math.min(.044, c.height * .03);
      }
      mixer.update(
        c.freeze ? 0 : dt * (c.sprinting && action === "Running_A" ? 1.39 : 1),
      );
    }
    for (const mat of materials) {
      mat.emissive.setHex(
        c.hit && !c.life ? 0xff853e : c.casting ? 0x58b9ff : 0,
      );
      mat.emissiveIntensity = c.freeze ? .78 : .16;
      if (team === 2) {
        mat.color.setHex(c.rogue ? 0x95b6dc : c.boss ? 0xffb482 : 0xffffff);
      }
    }
    marker.material.color.set(c.hit ? 0xffffff : c.shield ? 0xa6ffab : color);
    fill.scale.x = Math.min(1, c.hp / c.max);
    fill.position.x = (fill.scale.x - 1) * .725;
    pulse.visible = !!c.pulse;
    if (c.pulse) {
      pulse.scale.setScalar(.4 + (45 - c.pulse) * .16);
      pulse.material.opacity = c.pulse / 45;
    }
    warning.visible = timer.visible = !!c.wind && !c.life;
    if (c.wind) {
      warning.scale.setScalar(c.range / root.scale.x);
      timer.scale.setScalar(
        c.range / root.scale.x * (1 - c.wind / (c.windMax || 68)),
      );
      warning.material.opacity = c.wind < 16 ? 1 : .62;
    }
    const phase = (c.duration || 0) - c.attack - (c.combo === 3 ? 31 : 18);
    slash.visible = team === 0 && c.attack > 0 && phase >= -8 && phase < 12;
    slash.material.opacity = .62 * Math.max(0, 1 - Math.abs(phase) / 12);
    slash.rotation.set(
      -Math.PI / 2,
      c.yaw - Math.PI / 2 + phase * .056,
      c.combo === 3 ? .31 : .04,
      "YXZ",
    );
    slash.position.y = 1.15 + (c.height || 0) * .7 -
      phase * (c.combo === 3 ? .079 : .016);
    slash.scale.setScalar(c.combo === 3 ? 1.15 : 1);
    beam.visible = team === 1 && c.attack <= 38 && c.attack > 21;
    if (beam.visible) {
      beam.position.set((c.tx - c.x) / 2, 1, (c.tz - c.z) / 2);
      beam.rotation.y = Math.atan2(c.tx - c.x, c.tz - c.z);
      beam.scale.z = Math.hypot(c.tx - c.x, c.tz - c.z);
    }
    crown.visible = !c.life && !!(c.exposed || c.casting || c.boss && c.wind);
    crown.material.color.set(c.caster ? 0x87cdff : amber);
  }
  return { load, update, root, bar };
}
export function realm() {
  const scene = new T.Scene();
  scene.background = new T.Color(0x6076a1);
  scene.fog = new T.FogExp2(0xa2b5bd, .0094);
  const sun = new T.DirectionalLight(0xffdbac, 3.16);
  sun.position.set(-18, 29, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, {
    left: -26,
    right: 26,
    top: 26,
    bottom: -26,
    near: .5,
    far: 80,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .025;
  sun.shadow.bias = -.00025;
  const rim = new T.DirectionalLight(0x9dccff, 2.13);
  rim.position.set(1, 5, -10);
  scene.add(sun, rim, new T.HemisphereLight(0xfff1ea, 0x716786, 1.51));
  const courtyard = new T.Group();
  scene.add(courtyard);
  const expansion = 1;
  const animate = island(scene, glow);
  scene.add(sun.target);
  courtyard.scale.set(expansion, 1.21, expansion);
  const dust = abbey(courtyard, glow);
  const sky = mesh(
    scene,
    new T.SphereGeometry(490, 32, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        "varying vec3 skyPosition;void main(){skyPosition=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 skyPosition;void main(){
   vec3 d=normalize(skyPosition);
   vec3 sky=mix(vec3(.68,.75,.79),vec3(.12,.29,.52),smoothstep(-.02,.42,d.y));
   float r=length(d-normalize(vec3(.16,.27,-1.)));
   gl_FragColor=vec4(sky+vec3(.6,.49,.29)*(1.-smoothstep(.078,.08,r))+vec3(.56,.25,.09)*exp(-r*5.),1.);
   }`,
    }),
  );
  sky.renderOrder = -1;
  for (const side of [-1, 1]) {
    const base = mesh(
      scene,
      new T.CylinderGeometry(2, 2.45, 5, 8),
      new T.MeshStandardMaterial({ color: 0x243450 }),
      9 * side * expansion,
      -2.5,
      -14 * expansion,
    );
    mesh(
      base,
      new T.CylinderGeometry(2.12, 2.12, .21, 8),
      new T.MeshStandardMaterial({ color: 0x876442 }),
      0,
      2.47,
    );
  }
  const heroes = [actor(scene, 0), actor(scene, 1)],
    posts = patrols(false),
    foes = posts.map(() => actor(scene, 2));
  const town = village(scene, glow);
  const loader = new GLTFLoader();

  loader.load("/assets/Paladin.glb", (g) => {
    const m = g.scene, bounds = new T.Box3().setFromObject(m);
    m.traverse((o) => {
      if (o.isMesh) {
        o.material = new T.MeshStandardMaterial({
          color: 0x776854,
          metalness: .24,
          roughness: .7,
        });
      }
    });
    const scale = 6.5 / (bounds.max.y - bounds.min.y);
    m.scale.setScalar(scale);
    for (const s of [-1, 1]) {
      const statue = m.clone();
      statue.position.set(
        s * 9 * expansion,
        -bounds.min.y * scale,
        -14 * expansion,
      );
      statue.rotation.y = -s * .54;
      scene.add(statue);
    }
    document.body.dataset.statue = "ready";
  });
  const models = [
    "Knight",
    "Mage",
    "Revenant",
    "Lich",
  ];
  models
    .forEach((name, i) => {
      loader.load(
        "/assets/" + name + ".glb",
        (g) => {
          if (i < 2) town.load(g, i);
          for (
            const a of i >= 2
              ? foes.filter((_, slot) => posts[slot].caster === (i === 3))
              : [heroes[i]]
          ) a.load(g);
          document.body.dataset["asset" + i] = "ready";
        },
        undefined,
        () => {
          document.body.dataset["asset" + i] = "failed";
        },
      );
    });
  const drops = Array.from(
    { length: population },
    () => mesh(scene, new T.OctahedronGeometry(.41), flat(amber)),
  );
  const zones = posts.filter((p) => p.boss || p.caster).map(() => {
    const base = ring(scene, 0xff2458, 3.3, 3.3, .27);
    const edge = ring(scene, 0xff3762, 3.3, .11);
    const blast = mesh(
      scene,
      new T.CylinderGeometry(.3, 3.3, 5, 16),
      flat(0xff804d, .7),
    );
    return { base, edge, blast };
  });
  const up = new T.Vector3(0, 1, 0), direction = new T.Vector3();
  const flares = [0, 1].map(() => {
    const g = new T.Group();
    scene.add(g);
    g.userData.shock = ring(scene, amber, 1, .037, .84);
    const flash = new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    g.add(flash);
    for (let j = 0; j < 24; j++) {
      mesh(g, new T.OctahedronGeometry(1), flat(j % 2 ? 0xffc757 : 0xfff2c8));
    }
    return g;
  });

  let previous = 0, preview = false;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  function update(q) {
    const dt = Math.min(.1, Math.max(0, (q.time - previous) / 120));
    previous = q.time;

    preview = q.preview;
    town.update(q, dt, calm.matches);
    animate(calm.matches ? 0 : q.time);
    zones.forEach(({ base, edge, blast }, i) => {
      const z = q.hazards[i];
      base.visible = edge.visible = !!z;
      blast.visible = !!z && z.left <= 22;
      if (!z) return;
      const y = elevation(z.x, z.z);
      const normal = new T.Vector3(
        elevation(z.x - 1, z.z) - elevation(z.x + 1, z.z),
        2,
        elevation(z.x, z.z - 1) - elevation(z.x, z.z + 1),
      ).normalize();
      edge.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal);
      base.quaternion.copy(edge.quaternion);
      base.position.set(z.x, y + .14, z.z);
      edge.position.set(z.x, y + .16, z.z);
      base.scale.setScalar(Math.min(1, (112 - z.left) / 90));
      blast.position.set(z.x, y + 2.5, z.z);
      blast.material.opacity = z.left / 25;
    });
    dust.userData.flames.value = calm.matches ? 0 : q.time / 120;
    dust.rotation.y = calm.matches ? 0 : q.time * .00045;
    heroes.forEach((a, i) => a.update(q.heroes[i], dt));
    for (const f of foes) f.root.visible = false;
    for (const group of [q.foes, q.fallen]) {
      for (const e of group) {
        if (q.heroes.some((h) => h.active && range(h, e) < 58)) {
          foes[e.slot].update(e, dt);
        }
      }
    }
    flares.forEach((g, i) => {
      const h = q.heroes[i];
      g.visible = h.impact > 8 && h.active;
      const shock = g.userData.shock;
      shock.visible = h.active && h.impact > 0 &&
        ["kill", "heavy", "parry", "counter"].includes(h.weight);
      if (shock.visible) {
        shock.position.set(0, -1.1, 0);
        shock.scale.setScalar(.14 + 2.27 * Math.sqrt(1 - h.impact / 30));
        shock.material.color.setHex(h.weight === "parry" ? ice : amber);
        shock.material.opacity = h.impact / 30;
      }
      if (!g.visible) return;
      const t = (30 - h.impact) / 22;
      const heavy = h.weight !== "light";
      g.position.set(h.fx, elevation(h.fx, h.fz) + 1.22, h.fz);
      g.scale.setScalar(heavy ? 1.43 : .93);
      g.children.forEach((m, j) => {
        if (!j) {
          m.material.opacity = calm.matches ? 0 : Math.max(0, 1 - t * 2.6);
          m.material.color.setHex(h.effect === "parry" ? ice : 0xffb451);
          m.scale.setScalar(3.1);
          return;
        }
        const a = j * 2.4;
        m.position.set(
          Math.cos(a) * t * 1.6,
          t * (j % 5 - 1) - 2 * t * t,
          Math.sin(a) * t * 1.6,
        );
        m.scale.set(.045, .22, .045).multiplyScalar(1 - t);
        m.quaternion.setFromUnitVectors(
          up,
          direction.copy(m.position).normalize(),
        );
        m.material.color.setHex(
          h.effect === "parry" ? ice : j % 2 ? amber : 0xffffde,
        );
      });
    });
    drops.forEach((m, i) => {
      const d = q.drops[i];
      m.visible = !!d;
      if (!d) return;
      m.material.color.set(
        d.type === "gear" ? 0x72eaff : d.type === "heart" ? 0x64ff96 : 0xffce42,
      );
      m.scale.setScalar(d.type === "gear" ? 1.3 : 1);
      m.position.set(
        d.x,
        elevation(d.x, d.z) + .7 + .14 * Math.sin(q.time * .035),
        d.z,
      );
      m.rotation.y = q.time * .023;
    });
  }
  function render(renderer, camera, h, view, id) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    const ground = elevation(h.x, h.z);
    sun.position.set(h.x - 18, ground + 29, h.z + 15);
    sun.target.position.set(h.x, ground, h.z);
    sky.position.copy(sun.target.position);
    renderer.shadowMap.needsUpdate = true;

    if (preview) {
      for (const actor of heroes) actor.bar.visible = false;
      const wide = camera.aspect > 1.2;
      heroes.forEach((a, i) => {
        a.root.position.x = (i ? 1 : -1) * (wide ? .98 : .86);
      });
      const offset = wide ? -1.34 : 0;
      camera.position.set(offset, 1.64, wide ? 7.5 : 9.3);
      camera.lookAt(offset, 1.11, 3);
      renderer.render(scene, camera);
      return;
    }
    const first = view.first,
      a = view.yaw || 0,
      dx = Math.sin(a),
      dz = -Math.cos(a);
    // Orbit around the shoulder instead of pitching around a fixed camera.
    const zoom = view.zoom || 1;
    const pitch = first ? -.08 + view.pitch : Math.min(.24, -.39 + view.pitch);
    const radius = first ? 0 : (camera.aspect < 1 ? 5.25 : 4.66) * zoom;
    const side = first ? 0 : Math.min(1.05, radius * .23);
    const dist = radius * Math.cos(pitch);

    const heavy = ["kill", "heavy", "counter", "parry", "break"].includes(
      h.weight,
    );
    const kick = calm.matches ? 0 : (h.impact / 30) ** 2 * (heavy ? 1.65 : .74);
    const shock = kick * Math.sin((31 - h.impact) * .91);

    const rise = first
      ? 1.55 + h.height - (h.evade ? .41 : 0)
      : Math.max(.4, 1.43 + .58 * h.height - radius * Math.sin(pitch));
    camera.position.set(
      h.x - dx * dist - dz * side,
      ground + rise + shock * .073,
      h.z - dz * dist + dx * side,
    );
    camera.position.y = Math.max(
      camera.position.y,
      elevation(camera.position.x, camera.position.z) + .35,
    );
    camera.position.x += dx * kick * .155 + dz * shock * .079;
    camera.position.z += dz * kick * .155 - dx * shock * .079;
    camera.fov -= kick * 2.4;
    if (!calm.matches) camera.fov += view.widen || 0;
    camera.lookAt(
      camera.position.x + dx + dz * side / (dist + 4.5),
      camera.position.y + Math.tan(pitch),
      camera.position.z + dz - dx * side / (dist + 4.5),
    );
    // Clip foreground props when backing up against the arena perimeter.
    camera.near = first ? .08 : Math.max(.1, radius - 2.15);
    camera.updateProjectionMatrix();
    camera.rotateZ(kick * .015 * Math.sin(h.impact * 2));
    for (const actor of [...heroes, ...foes]) {
      if (!actor.root.visible) continue;
      const locked = view.target != null &&
        actor.root.userData.slot === view.target;
      actor.bar.material.color.setHex(locked ? 0xffdc85 : 0x1c1c39);
      actor.bar.scale.y = locked ? 1.42 : 1;
      actor.bar.quaternion.copy(camera.quaternion);
      const behind = (actor.root.position.x - h.x) * dx +
        (actor.root.position.z - h.z) * dz;
      actor.bar.visible = !actor.root.userData.fallen && actor !== heroes[id] &&
        behind > -.6 && range(actor.root.position, h) < 20;
    }
    const obscuring = [];
    for (const actor of [...heroes, ...foes]) {
      if (!actor.root.visible || actor === heroes[id]) continue;
      const x = actor.root.position.x - camera.position.x,
        z = actor.root.position.z - camera.position.z;
      if (
        !first && x * dx + z * dz < dist - .55 &&
        Math.abs(x * dz - z * dx) < 1.5
      ) {
        actor.root.visible = false;
        obscuring.push(actor.root);
      }
    }
    if (first) heroes[id].root.visible = false;
    renderer.render(scene, camera);
    camera.near = .1;
    camera.updateProjectionMatrix();
    heroes[id].root.visible = true;
    for (const root of obscuring) root.visible = true;
  }
  return { update, render };
}
