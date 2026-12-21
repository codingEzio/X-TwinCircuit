import { overlay } from "./equipment.js";
import { realm } from "./realm.js";
import * as T from "./three.module.js";
import { length, track } from "./physics.js";
export function graphics(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.autoClear = false;
  const world = new T.Scene(), camera = new T.PerspectiveCamera(62, 1, .1, 600);
  world.fog = new T.FogExp2(0xffdfbc, .006);
  world.background = new T.Color(0xffdfbc);
  world.add(new T.HemisphereLight(0xfff5ec, 0xbbacdf, 1.8));
  const sun = new T.DirectionalLight(0xffedcf, 2.15);
  sun.position.set(-80, 120, -70);
  world.add(sun);
  const sky = new T.Mesh(
    new T.SphereGeometry(460, 32, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        "varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 dir;void main(){
vec3 d=normalize(dir);
vec3 col=mix(vec3(1.,.87,.72),vec3(.17,.63,.87),smoothstep(.0,.53,d.y));
float r=distance(d,normalize(vec3(.33,.194,-1.)));
gl_FragColor=vec4(mix(col,vec3(1.,.99,.86),1.-smoothstep(.091,.094,r)),1.);
}`,
    }),
  );
  world.add(sky);
  const cube = new T.BoxGeometry(), peak = new T.ConeGeometry(1, 1, 7);
  const batches = new Map();
  function prop(x, y, z, w, h, l, color, yaw = 0, geo = cube, roll = 0) {
    const obj = new T.Object3D();
    obj.position.set(x, y, z);
    obj.scale.set(w, h, l);
    obj.rotation.set(0, -yaw, roll, "YXZ");
    obj.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, []);
    batches.get(geo).push([obj.matrix, new T.Color(color)]);
  }
  prop(47, -.42, -73, 780, .6, 780, 0x50c9bf);
  prop(47, -.22, -73, 139, .38, 287, 0x7fbd64);
  let seed = 37;
  const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let i = 0; i < 95; i++) {
    const a = i * 2.4, r = 170 + rand() * 110;
    prop(
      47 + Math.cos(a) * r,
      0,
      -73 + Math.sin(a) * r,
      39,
      40 + rand() * 145,
      50,
      i % 2 ? 0x726294 : 0x437994,
      a,
      peak,
    );
  }
  for (let i = 0; i < 360; i++) {
    const d = i * length / 360, [x, , a] = track(d), [, z] = track(d);
    const strip = (offset, y, w, h, color, l = 1.79) =>
      prop(
        x + Math.cos(a) * offset,
        y,
        z + Math.sin(a) * offset,
        w,
        h,
        l,
        color,
        a,
      );
    strip(0, 0, 18, .08, 0x383b50, 2.1);
    if (i % 6 < 3) strip(0, .047, .14, .01, 0xfff5d4);
    for (const side of [-1, 1]) {
      strip(side * 7.95, .056, .19, .016, 0xfffae2);
      strip(side * 8.58, .06, 1, .03, i % 4 < 2 ? 0xff493d : 0xffffff, 2);
      strip(side * 10.5, 0, 3, .06, 0xe6bd76, 2.1);
      strip(side * 12.3, .44, .47, .98, i % 8 < 4 ? 0x18455b : 0xd5efe8, 2.24);
      if (i % 12 === 0) {
        const k = side * (15 + rand() * 5),
          px = x + Math.cos(a) * k,
          pz = z + Math.sin(a) * k,
          H = 4 + rand() * 6;
        prop(px, H / 2, pz, .42, H, .42, 0x754c3b);
        for (let j = 0; j < 7; j++) {
          const u = j * Math.PI * 2 / 7;
          prop(
            px + Math.cos(u) * 1.4,
            H,
            pz + Math.sin(u) * 1.4,
            3.8,
            .25,
            1,
            j % 2 ? 0x197856 : 0x5dbb54,
            u,
            cube,
            .22,
          );
        }
      }
      if (i % 9 === 0 && a % Math.PI > .02) {
        strip(-12, 2.05, 1.3, 2.4, 0x202433, 2.7);
        for (const s of [-1, 1]) {
          prop(
            x - 11.25 * Math.cos(a),
            2.05 + s * .33,
            z - 11.25 * Math.sin(a),
            .22,
            .36,
            1.52,
            0xffed34,
            a,
            cube,
            0,
          );
        }
      }
    }
  }
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 3; j++) {
      prop(
        (i - 11.5) * .66,
        .07,
        -3 - j * .66,
        .66,
        .035,
        .66,
        (i + j) % 2 ? 0xffffff : 0x121622,
      );
    }
  }
  for (const s of [-1, 1]) prop(s * 10, 3.75, -3, .7, 7.5, .8, 0x172131);
  prop(0, 7, -3, 21, 1.65, 1, 0x192336);
  for (let i = -8; i <= 8; i++) {
    prop(i, 7, -2.45, .62, .3, .15, i % 2 ? 0xff573b : 0xffed54);
  }
  for (let i = 0; i < 48; i++) {
    const x = 24 + rand() * 46, z = -rand() * 146, h = 3 + rand() * 14;
    prop(x, h / 2, z, 5, h, 6, i % 2 ? 0xffcd8b : 0xfff4da);
    prop(x, h + 1.8, z, 5, 4, 5, 0xb94848, 0, peak);
    for (let k = 2; k < h; k += 2.7) prop(x, k, z, 5.1, .95, 4.7, 0x367786);
  }
  for (const [geo, items] of batches) {
    const mesh = new T.InstancedMesh(
      geo,
      new T.MeshLambertMaterial({ flatShading: true }),
      items.length,
    );
    items.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    world.add(mesh);
  }
  function car(color) {
    const g = new T.Group();
    function part(x, y, z, w, h, l, c, angle = 0) {
      const m = new T.Mesh(
        cube,
        new T.MeshStandardMaterial({ color: c, roughness: .43 }),
      );
      m.position.set(x, y, z);
      m.scale.set(w, h, l);
      m.rotation.x = angle;
      g.add(m);
    }
    const black = 0x101525;
    part(0, .095, 0, 2.31, .03, 4.49, 0x272438);
    part(0, .48, 0, 2.08, .43, 4.22, black);
    part(0, .79, 0, 2.12, .55, 4.14, color);
    part(0, 1.22, 0, 1.74, .51, 1.88, 0x132f44);
    part(0, 1.25, -1, 1.75, .12, 1.04, 0x194059, -.53);
    part(0, 1.24, 1, 1.75, .1, .94, black, .58);
    part(0, 1.52, 0, 1.78, .11, 1.51, color);
    part(0, 1.39, 1.86, 2.29, .1, .38, black);
    part(0, .83, 2.09, 1.98, .35, .08, black);
    part(0, .6, 2.15, .53, .19, .04, 0xffdf71);
    for (const s of [-1, 1]) {
      part(.72 * s, 1.19, 1.87, .1, .36, .12, black);
      part(.68 * s, .87, 2.145, .55, .14, .06, 0xff1636);
      part(.8 * s, .37, 2.15, .32, .12, .08, 0x9099b0);
      part(1.1 * s, 1.16, -.65, .28, .14, .22, color);
      for (const z of [-1.33, 1.33]) {
        const wheel = new T.Mesh(
          new T.CylinderGeometry(.42, .42, .33, 16),
          new T.MeshStandardMaterial({ color: black }),
        );
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(s * .99, .48, z);
        g.add(wheel);
      }
    }
    world.add(g);
    return g;
  }
  const dungeon = realm(), foreground = overlay();
  const cars = [car(0xff4017), car(0x00bbff)];
  const jets = cars.map((car) => {
    const group = new T.Group();
    for (const x of [-.8, .8]) {
      const m = new T.Mesh(
        new T.ConeGeometry(.18, 2, 10),
        new T.MeshBasicMaterial({ color: 0x44edff }),
      );
      m.rotation.x = Math.PI / 2;
      m.position.set(x, .39, 3.1);
      group.add(m);
    }
    car.add(group);
    return group;
  });
  let size = "";
  return (state, views, ratio, cameras = []) => {
    const w = innerWidth, h = innerHeight, key = [w, h, ratio].join();
    if (key !== size) {
      size = key;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
    }
    state.cars.forEach((c, i) => {
      jets[i].visible = state.quest.heroes[i].charge > 0;
      cars[i].visible = state.seats.includes(i);
      cars[i].position.set(c.x, 0, c.z);
      cars[i].rotation.y = -c.yaw;
    });
    if (views.some((id) => state.quest.heroes[id].active)) {
      dungeon.update(state.quest);
    }
    renderer.setScissorTest(true);
    views.forEach((id, i) => {
      const stacked = w < h * 1.1,
        W = w / (stacked ? 1 : views.length),
        H = h / (stacked ? views.length : 1);
      renderer.setViewport(
        i * W * (stacked ? 0 : 1),
        stacked ? (views.length - 1 - i) * H : 0,
        W,
        H,
      );
      renderer.setScissor(
        i * W * (stacked ? 0 : 1),
        stacked ? (views.length - 1 - i) * H : 0,
        W,
        H,
      );
      renderer.clear();
      camera.aspect = W / H;
      const hero = state.quest.heroes[id],
        view = cameras[i] || {},
        first = view.first;
      camera.fov = first
        ? 78
        : hero.active
        ? (state.quest.preview ? 55 : 64)
        : hero.charge
        ? 71
        : 62;
      camera.updateProjectionMatrix();
      if (hero.active) {
        dungeon.render(renderer, camera, hero, view, id);
        if (first && !hero.revive) {
          foreground(renderer, camera.aspect, id, hero);
        }
        return;
      }
      const c = state.cars[id], a = c.yaw, dist = 7.2 + Math.abs(c.v) * .032;
      camera.position.set(
        c.x - Math.sin(a) * dist,
        3.9,
        c.z + Math.cos(a) * dist,
      );
      camera.lookAt(c.x + Math.sin(a) * 9, .95, c.z - Math.cos(a) * 9);
      if (first) {
        camera.position.set(c.x, 1.32, c.z);
        camera.lookAt(c.x + Math.sin(a) * 12, 1.03, c.z - Math.cos(a) * 12);
        cars[id].visible = false;
      }
      sky.position.copy(camera.position);
      renderer.render(world, camera);
      cars[id].visible = true;
      if (first) foreground(renderer, camera.aspect, id, null);
    });
  };
}
