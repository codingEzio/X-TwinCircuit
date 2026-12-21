import * as T from "./three.module.js";
import { elevation, pathDistance, scenery, sites } from "./world.js";
import { stoneNoise } from "./kernels.js";

// Dirt tracks follow the same height field as the actors. A fine tile adds
// ground detail without painting new textures as either camera moves.
function landscape(scene, random) {
  const plane = new T.PlaneGeometry(512, 512, 320, 320);
  plane.rotateX(-Math.PI / 2);
  const vertices = plane.attributes.position;
  const colors = [], color = new T.Color(), trail = new T.Color(0xc6a572);
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), z = vertices.getZ(i), r = Math.hypot(x, z);
    const y = elevation(x, z);
    vertices.setY(i, y - .045);
    color.setHex(
      r > 231
        ? 0xd7bc89
        : z < -133
        ? 0x84908c
        : x > 55 && z < 0
        ? 0x9b883d
        : z > 75
        ? 0x98a451
        : 0x547d55,
    );
    const patch = Math.sin(.12 * x) + Math.sin(z * .08) +
      Math.sin((x - z) * .15);
    color.multiplyScalar(.91 + .09 * patch + random() * .17);
    color.lerp(
      trail,
      1 - T.MathUtils.smoothstep(pathDistance(x, z) + random() * .6, 1.45, 3.9),
    );
    colors.push(...color.toArray());
  }
  plane.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  plane.computeVertexNormals();
  const data = stoneNoise(256);
  for (let i = 0; i < data.data.length; i += 4) {
    data.data.fill(145 + data.data[i] * .43, i, i + 3);
  }
  const map = new T.DataTexture(new Uint8Array(data.data), 256, 256);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(76, 76);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const ground = new T.Mesh(
    plane,
    new T.MeshStandardMaterial({ vertexColors: true, map, roughness: 1 }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  const sea = new T.Mesh(
    new T.PlaneGeometry(1200, 1200),
    new T.MeshPhongMaterial({
      color: 0x337886,
      specular: 0xd8eeff,
      shininess: 35,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.84;
  scene.add(sea);
}

// Cross two translucent, needle-edged silhouettes around each trunk.
function evergreen(random) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext("2d");
  for (let row = 0; row < 46; row++) {
    const y = 421 - row * 9;
    for (const dir of [-1, 1]) {
      const width = (y / 421) ** .74 * 105 * (.58 + .45 * random());
      const slope = random() * .46 + .18;
      const shade = Math.round(31 + 57 * random() + row * .9);
      g.strokeStyle = "rgb(" + Math.round(shade * .56) + "," + shade + "," +
        Math.round(shade * .77) + ")";
      g.beginPath();
      g.lineWidth = 2.6;
      for (let i = 0; i < width; i++) {
        const x = 128 + dir * i, b = y + i * slope;
        g.moveTo(x, b);
        g.lineTo(x + dir * (3 + random() * 9), b - 5 - random() * 17);
        g.moveTo(x, b);
        g.lineTo(x + dir * random() * 10, b + random() * 14);
      }
      g.stroke();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshLambertMaterial({ map, alphaTest: .4, side: T.DoubleSide });
}

export function island(scene, glow) {
  let seed = 841;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  landscape(scene, random);
  const pine = new T.PlaneGeometry();
  const box = new T.BoxGeometry(),
    cone = new T.ConeGeometry(1, 1, 9),
    cylinder = new T.CylinderGeometry(.84, 1, 1, 12),
    rock = new T.DodecahedronGeometry(1, 0);
  const groups = new Map(), o = new T.Object3D();
  const gold = 0xc19347, slate = 0x434759, stone = 0xb4ab99;
  function put(geo, x, y, z, w, h, d, color, yaw = 0, tilt = 0) {
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    o.rotation.set(0, yaw, tilt);
    o.updateMatrix();
    if (!groups.has(geo)) groups.set(geo, []);
    groups.get(geo).push([o.matrix.clone(), new T.Color(color)]);
  }
  let mill;
  for (const { x, z, r, h, kind } of scenery) {
    const y = elevation(x, z), a = random() * Math.PI;
    if (kind === "column") continue; // detailed masonry supplied by the abbey
    if (kind === "rock") {
      put(
        rock,
        x,
        y,
        z,
        r,
        h,
        r * .86,
        random() < .5 ? 0x686875 : 0x808278,
        a,
        .34,
      );
    } else if (kind === "pine" || kind === "oak") {
      put(cylinder, x, y + h * .29, z, r * .68, h * .65, r * .68, 0x453531);
      if (kind === "pine") {
        for (const yaw of [a, a + Math.PI / 3, a + 2 * Math.PI / 3]) {
          put(pine, x, y + h * .5, z, h * .54, h, 1, 0xffffff, yaw);
        }
      } else {
        for (let i = 0; i < 5; i++) {
          const t = a + i * 2.4;
          put(
            rock,
            x + Math.sin(t) * h * .17,
            y + h * (.62 + i * .056),
            z + Math.cos(t) * h * .17,
            h * .25,
            h * .22,
            h * .23,
            [0x99451f, 0xb35a23, 0xdf8824, 0xf3ad3d, 0xefcd69][i],
            t,
            .25,
          );
        }
      }
    } else if (kind === "pillar") {
      put(box, x, y + h / 2 - .32, z, 1.44, h, 1.5, slate, a, .12);
      put(box, x - .51, y + h - .68, z, 1.51, .23, 1.57, gold, a);
    } else {
      put(cylinder, x, y + h / 2 - 1, z, r, h + 2, r, stone);
      for (const t of [.15, .82, 1]) {
        put(cylinder, x, y + h * t, z, r * 1.06, .58, r * 1.06, slate);
      }
      put(
        cone,
        x,
        y + h * 1.16,
        z,
        r * 1.27,
        h * .34,
        r * 1.27,
        kind === "keep" ? slate : 0x892f27,
      );
      for (let k = 0; k < 8; k++) {
        const t = k * Math.PI / 4;
        put(
          box,
          x + Math.sin(t) * r * .89,
          y + h * .74,
          z + Math.cos(t) * r * .89,
          .51,
          h * .12,
          .26,
          0x332b32,
          t,
        );
        put(
          box,
          x + Math.sin(t) * r * .95,
          y + h + .41,
          z + Math.cos(t) * r * .95,
          .82,
          1,
          .8,
          stone,
          t,
        );
      }
      if (kind === "mill") {
        mill = new T.Group();
        mill.position.set(x, y + 8, z + 3.3);
        const sail = new T.BoxGeometry(1.06, 5, .2),
          linen = new T.MeshStandardMaterial({ color: 0xffe9b7 });
        for (let k = 0; k < 4; k++) {
          const arm = new T.Mesh(sail, linen);
          arm.rotation.z = k * Math.PI / 2;
          arm.translateY(3.18);
          mill.add(arm);
        }
        scene.add(mill);
      }
    }
  }
  for (const { x, z, kind } of sites.slice(1)) {
    const y = elevation(x, z);
    if (kind === "keep" || kind === "gate") {
      put(box, x, y + 7, z - 4, 17, 1.5, 3, slate);
    }
    for (let k = 0; k < 14; k++) {
      const a = k * Math.PI / 7;
      put(
        box,
        x + Math.sin(a) * 3,
        elevation(x + Math.sin(a) * 3, z + Math.cos(a) * 3) + .08,
        z + Math.cos(a) * 3,
        .98,
        .45,
        .48,
        gold,
        a,
      );
    }
    put(rock, x, y + 1.78, z, .54, 1.22, .54, 0xffb346);
    const flare = new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        color: 0xffc451,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    flare.position.set(x, y + 2, z);
    flare.scale.set(6, 9, 1);
    scene.add(flare);
    const ray = new T.Mesh(
      new T.CylinderGeometry(.04, .18, 23, 6),
      new T.MeshBasicMaterial({
        color: 0xffd181,
        transparent: true,
        opacity: .52,
        depthWrite: false,
      }),
    );
    ray.position.set(x, y + 12, z);
    scene.add(ray);
  }
  // Grass tufts and wildflowers along the trail shoulders.
  for (let i = 0; i < 13500; i++) {
    const x = random() * 474 - 237,
      z = random() * 474 - 237,
      d = Math.hypot(x, z);
    if (d < 19 || d > 232 || pathDistance(x, z) < 2.8) continue;
    const y = elevation(x, z);
    put(
      cone,
      x,
      y + .09,
      z,
      .14,
      .18 + random() * .39,
      .14,
      i % 8 ? 0x697631 : 0xfbd983,
      0,
      random() - .5,
    );
  }
  for (let i = 0; i < 66; i++) {
    const a = i * 2.4, r = 317 + random() * 55;
    put(
      cone,
      Math.sin(a) * r,
      -8,
      Math.cos(a) * r,
      68,
      45 + random() * 76,
      54,
      0x687681,
      a,
    );
  }
  for (const [geo, items] of groups) {
    const batch = new T.InstancedMesh(
      geo,
      geo === pine
        ? evergreen(random)
        : new T.MeshStandardMaterial({ flatShading: true }),
      items.length,
    );
    items.forEach(([matrix, color], i) => {
      batch.setMatrixAt(i, matrix);
      batch.setColorAt(i, color);
    });
    batch.receiveShadow = true;
    batch.castShadow = geo !== cone;
    scene.add(batch);
  }
  return (time) => {
    mill.rotation.z = time * .002;
  };
}
