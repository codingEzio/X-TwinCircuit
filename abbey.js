import { stoneNoise } from "./kernels.js";
import * as T from "./three.module.js";
const tau = 2 * Math.PI;
function canvas(n) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  return c.getContext("2d");
}
// A deterministic relief map shared by paving and pillars. No frame-time paint.
function masonry(random) {
  const ctx = canvas(1024);
  ctx.fillStyle = "#373737";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 8; y++) {
    for (let x = -1; x < 4; x++) {
      const u = x * 256 + (y % 2) * 128, v = y * 128;
      const tone = 142 + random() * 50;
      ctx.fillStyle = "rgb(" + [tone, tone, tone] + ")";
      ctx.beginPath();
      ctx.roundRect(u + 2, v + 2, 252, 124, 4 + random() * 6);
      ctx.fill();
      ctx.strokeStyle = "#777";
      ctx.lineWidth = 2;
      ctx.stroke();
      if (random() < .55) {
        ctx.beginPath();
        ctx.moveTo(u + 64, v + 2);
        for (let i = 1; i < 8; i++) {
          ctx.lineTo(u + 64 + i * 10 + random() * 23, v + i * 12);
        }
        ctx.strokeStyle = "#59595981";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }
  for (const size of [16, 64, 256, 1024]) {
    const layer = canvas(size);
    layer.putImageData(stoneNoise(size), 0, 0);
    ctx.globalAlpha = .21;
    ctx.drawImage(layer.canvas, 0, 0, 1024, 1024);
  }
  const map = new T.CanvasTexture(ctx.canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
export function halo() {
  const g = canvas(128), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [t, v] of [[0, 1], [.14, .74], [.47, .2], [1, 0]]) {
    r.addColorStop(t, "rgba(255,255,255," + v + ")");
  }
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(g.canvas);
}
export function abbey(scene, glow) {
  let seed = 53;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const flames = { value: 0 };
  const flameMaterial = new T.ShaderMaterial({
    uniforms: { clock: flames },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: `varying vec2 v; varying float phase;
    void main(){v=uv;phase=modelMatrix[3].x;
    vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
    gl_Position=projectionMatrix*(center+vec4(position.xy,0.,0.));}`,
    fragmentShader: `uniform float clock;varying vec2 v;varying float phase;
    void main(){
      float y=v.y,t=phase+clock*7.;
      float x=(v.x-.5)*2.+y*(.16*sin(t-7.*y)+.09*sin(1.7*t-12.*y));
      float fire=1.-length(vec2(x*1.36,y*1.18))-.18*y;
      fire+=.13*sin(x*18.+y*5.+t)*sin(t*.76-y*8.)+.08*sin(x*35.-t+.7);
      float opacity=smoothstep(.0,.18,fire)*smoothstep(0.,.13,y);
      gl_FragColor=vec4(mix(vec3(1.,.18,.015),vec3(1.,.95,.45),smoothstep(.14,.82,fire)),opacity);
    }`,
  });
  const stone = masonry(random);
  const ground = stone.clone();
  ground.repeat.set(5, 5);
  const floor = new T.Mesh(
    new T.CircleGeometry(15, 128),
    new T.MeshStandardMaterial({
      map: ground,
      roughness: .74,
      bumpMap: ground,
      bumpScale: .066,
      color: 0x999498,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const geom = new T.BoxGeometry(),
    column = new T.CylinderGeometry(.5, .54, 1, 14),
    peak = new T.ConeGeometry(.62, 1, 8);
  const batches = new Map();
  function put(shape, x, y, z, w, h, d, yaw, color, tilt = 0) {
    const o = new T.Object3D();
    o.position.set(x, y, z);
    o.rotation.order = "YXZ";
    o.rotation.set(0, yaw, tilt);
    o.scale.set(w, h, d);
    o.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape).push([o.matrix, new T.Color(color)]);
  }
  const brass = 0xab834d, slate = 0x77757a, stoneGrey = 0x949192;
  // Leave eight gaps in the arcade so the trails stay open.
  for (let i = 0; i < 24; i++) {
    const a = tau * i / 24, x = Math.sin(a), z = Math.cos(a);
    if (i % 3 === 0) continue;
    const h = 4.6;
    const block = (y, w, height, depth, color) =>
      put(geom, x * 16.6, y, z * 16.6, w, height, depth, a, color);
    block(.5, 2, 1, 2, slate);
    block(1.06, 2.14, .12, 2.14, brass);
    put(column, x * 16.6, h / 2 + 1, z * 16.6, 1.41, h, 1.41, a, stoneGrey);
    for (const side of [-1, 1]) {
      put(
        column,
        x * 16.6 + z * .58 * side,
        h / 2 + 1,
        z * 16.6 - x * .58 * side,
        .48,
        h,
        .48,
        a,
        slate,
      );
    }
    block(h + .9, 1.82, .32, 1.8, stoneGrey);
    block(h + 1.17, 1.4, .25, 1.4, brass);
    put(peak, x * 16.6, h + 2.45, z * 16.6, 1.28, 2.5, 1.28, a, slate);
    if (i % 3 === 1) {
      const mid = a + Math.PI / 24;
      for (let j = 0; j < 15; j++) {
        const t = (j + .5) * Math.PI / 15, dx = 2.16 * Math.cos(t);
        put(
          geom,
          16.44 * Math.sin(mid) + dx * Math.cos(mid),
          4.19 + 2.16 * Math.sin(t),
          16.44 * Math.cos(mid) - dx * Math.sin(mid),
          .73,
          .51,
          1.09,
          mid,
          j === 7 ? brass : slate,
          t,
        );
      }
    }
    put(geom, x * 14.51, .15, z * 14.51, 3.79, .34, 1.0, a, slate);
    if (i % 3 === 1) {
      put(column, x * 14.25, .73, z * 14.25, .82, 1.45, .82, a, slate);
      put(column, x * 14.25, 1.44, z * 14.25, 1.03, .22, 1.03, a, brass);
      const fire = new T.Sprite(
        new T.SpriteMaterial({
          map: glow,
          color: 0xff782b,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      fire.position.set(x * 14.25, 1.83, z * 14.25);
      fire.scale.set(2.4, 3, 1);
      scene.add(fire);
      const flamesheet = new T.Mesh(
        new T.PlaneGeometry(1.14, 1.32),
        flameMaterial,
      );
      flamesheet.position.set(x * 14.25, 2.13, z * 14.25);
      scene.add(flamesheet);
      const light = new T.Mesh(
        new T.PlaneGeometry(6, 6),
        new T.MeshBasicMaterial({
          map: glow,
          color: 0xff823f,
          transparent: true,
          opacity: .54,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      light.rotation.x = -Math.PI / 2;
      light.position.set(x * 13.4, .032, z * 13.4);
      scene.add(light);
    }
  }
  for (let i = 0; i < 280; i++) {
    const a = random() * tau, r = 12.9 + random() * 2, w = .07 + random() * .38;
    put(
      geom,
      r * Math.sin(a),
      .01,
      r * Math.cos(a),
      w,
      w * .57,
      w * 1.4,
      a,
      slate,
      random(),
    );
  }
  for (const [g, items] of batches) {
    const obj = new T.InstancedMesh(
      g,
      new T.MeshStandardMaterial({
        map: stone,
        bumpMap: stone,
        bumpScale: .071,
      }),
      items.length,
    );
    items.forEach(([m, c], i) => {
      obj.setMatrixAt(i, m);
      obj.setColorAt(i, c);
    });
    scene.add(obj);
  }
  const inlay = new T.MeshStandardMaterial({
    color: 0xb58a55,
    metalness: .47,
    roughness: .52,
  });
  for (const r of [3.1, 3.24, 8, 12.56, 12.83]) {
    const ring = new T.Mesh(new T.RingGeometry(r - .044, r, 160), inlay);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .012;
    scene.add(ring);
  }
  const points = [];
  for (let i = 0; i < 610; i++) {
    points.push(random() * 32 - 16, random() * 9, random() * 32 - 16);
  }
  const dust = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(points, 3),
    ),
    new T.PointsMaterial({
      color: 0xffba69,
      map: glow,
      transparent: true,
      depthWrite: false,
      size: .104,
      blending: T.AdditiveBlending,
    }),
  );
  dust.userData.flames = flames;
  scene.add(dust);
  return dust;
}
