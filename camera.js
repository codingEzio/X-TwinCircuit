import { stick } from "./input.js";

export function freshView() {
  return {
    yaw: 0,
    pitch: 0,
    first: false,
    target: null,
    sprint: false,
    zoom: 1,
    widen: 0,
    moveX: 0,
    moveY: 0,
    fastDrag: false,
  };
}
export function look(view, dx, dy) {
  if (dx || dy) view.target = null;
  view.yaw += dx;
  view.pitch = Math.max(
    -.84,
    Math.min(view.first ? 1.19 : .64, view.pitch - dy),
  );
}
export function center(view, hero) {
  view.target = null;
  view.pitch = 0;
  view.yaw = Math.PI - hero.yaw;
}
export function lock(view, hero, foes) {
  if (view.target !== null) {
    view.target = null;
    return;
  }
  let best = Infinity;
  for (const foe of foes) {
    const x = foe.x - hero.x, z = foe.z - hero.z;
    if (Math.hypot(x, z) > 17) continue;
    const error = Math.atan2(x, -z) - view.yaw;
    const cost = Math.hypot(x, z) + 6 * (1 - Math.cos(error));
    if (cost < best) {
      view.target = foe.slot;
      best = cost;
    }
  }
}
export function updateView(view, pad, keys, second, dt, hero, foes) {
  view.widen += ((hero.sprinting ? 3 : 0) - view.widen) *
    (1 - Math.exp(-dt * 10));
  const [sx, sy] = stick(pad, 2, .13);
  const key = (a, b) => Number(keys.has(second ? b : a));
  const horizontal = sx + key("KeyL", "BracketRight") -
    key("KeyJ", "BracketLeft");
  const vertical = sy + key("KeyK", "Quote") - key("KeyI", "Semicolon");
  const curve = (x) => x * (.35 + .65 * Math.abs(x));
  if (horizontal || vertical) {
    look(view, curve(horizontal) * dt * 4.35, curve(vertical) * dt * 2.65);
  }
  if (view.target === null) return;
  const foe = foes.find((e) => e.slot === view.target);
  if (!foe || Math.hypot(foe.x - hero.x, foe.z - hero.z) > 20) {
    view.target = null;
    return;
  }
  const delta = Math.atan2(foe.x - hero.x, hero.z - foe.z) - view.yaw;
  view.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) *
    (1 - Math.exp(-dt * 15));
  view.pitch *= Math.exp(-dt * 8);
}

// Pin a drag to the viewport where it started, even across the split.
export function bindTrackpad(canvas, cameras, players, keys, taps) {
  const side = (e) =>
    players() > 1 &&
      (innerWidth < innerHeight * 1.1
        ? e.clientY > innerHeight / 2
        : e.clientX > innerWidth / 2)
      ? 1
      : 0;
  const drags = new Map();
  canvas.oncontextmenu = (e) => {
    if (players()) e.preventDefault();
  };
  canvas.addEventListener("wheel", (e) => {
    if (!players()) return;
    e.preventDefault();
    const v = cameras[side(e)];
    if (e.ctrlKey) {
      v.zoom = Math.max(
        .67,
        Math.min(1.48, v.zoom * Math.exp(e.deltaY * .008)),
      );
    } else {
      const gain = e.deltaMode === 1 ? .072 : .0046;
      look(v, e.deltaX * gain, e.deltaY * gain * .76);
    }
  }, { passive: false });
  canvas.onpointerdown = (e) => {
    if (!players()) return;
    const i = side(e), guard = i ? "Slash" : "KeyR";
    const width = innerWidth /
      (players() > 1 && innerWidth >= innerHeight * 1.1 ? 2 : 1);
    canvas.setPointerCapture(e.pointerId);
    const block = e.button === 2 || e.ctrlKey;
    drags.set(e.pointerId, {
      i,
      x: e.clientX,
      y: e.clientY,
      block,
      guard,
      moved: false,
      walk: !block && e.clientX % width < width * .45,
    });
    if (block) {
      keys.add(guard);
      taps.add(guard);
    }
  };
  canvas.onpointermove = (e) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    const x = e.clientX - d.x, y = e.clientY - d.y;
    if (!d.moved && x * x + y * y < 16) return;
    d.moved = true;
    if (d.walk) {
      const v = cameras[d.i];
      const radius = Math.hypot(x, y);
      v.moveX = x / Math.max(70, radius);
      v.moveY = y / Math.max(70, radius);
      v.fastDrag = radius > 113;
      return;
    }
    look(cameras[d.i], x * .006, y * .0045);
    d.x = e.clientX;
    d.y = e.clientY;
  };
  function finish(e) {
    const d = drags.get(e.pointerId);
    if (!d) return;
    drags.delete(e.pointerId);
    if (d.walk) reset(cameras[d.i]);
    if (d.block) keys.delete(d.guard);
    else if (!d.moved && e.type === "pointerup") {
      taps.add(d.i ? "ShiftRight" : "Space");
    }
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      finish;
  function reset(v) {
    v.moveX = v.moveY = 0;
    v.fastDrag = false;
  }
  return () => {
    drags.clear();
    cameras.forEach(reset);
  };
}
