// A radial dead zone preserves diagonal reach without snapping to axes.
export function stick(pad, index, dead = .14) {
  const x = pad?.axes[index] || 0, y = pad?.axes[index + 1] || 0;
  const radius = Math.hypot(x, y);
  if (radius <= dead) return [0, 0];
  const scale = (Math.min(1, radius) - dead) / ((1 - dead) * radius);
  return [x * scale, y * scale];
}
export const tapSlots = [2, 3, 4, 6, 7, 9, 10, 12, 13];
export function input(
  pad,
  keys,
  second = false,
  adventure = false,
  yaw = 0,
  view = null,
) {
  const [left, right, gas, brake, slide] = second
    ? ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "ShiftRight"]
    : ["KeyA", "KeyD", "KeyW", "KeyS", "Space"];
  const key = (k) => Number(keys.has(k));
  const b = (i) => pad?.buttons[i]?.value || 0;
  if (adventure) {
    const [x, y] = stick(pad, 0);
    const clamp = (n) => Math.min(1, Math.max(-1, n));
    const jump = view?.suppressJump || view?.contextUse ? 0 : b(0);
    return [
      clamp(key(right) - key(left) + x + (view?.moveX || 0)),
      Math.max(
        Number(!!(view?.sprint || view?.fastDrag)),
        key(second ? "Backslash" : "ShiftLeft"),
      ),
      Math.max(jump, key(second ? "KeyH" : "KeyC")),
      Math.max(b(2), key(slide)),
      Math.max(b(6) > .18 ? 1 : 0, key(second ? "Slash" : "KeyR")),
      clamp(key(brake) - key(gas) + y + (view?.moveY || 0)),
      Math.max(b(5), key(second ? "Period" : "KeyE")),
      Math.max(b(1), b(4), key(second ? "Comma" : "KeyQ")),
      Math.atan2(Math.sin(yaw), Math.cos(yaw)) / Math.PI,
      Math.max(b(12), key(second ? "KeyN" : "Digit1")),
      Math.max(b(13), key(second ? "KeyM" : "Digit2")),
      Number(!!view && !view.first && view.target === null),
      Math.max(b(7) > .22 ? 1 : 0, key(second ? "KeyP" : "KeyV")),
      Math.max(key(second ? "KeyY" : "KeyZ"), view?.contextUse ? b(0) : 0),
    ];
  }
  const axis = pad?.axes[0] || 0;
  const analog = Math.sign(axis) * Math.max(0, (Math.abs(axis) - .14) / .86);
  const y = pad?.axes[1] || 0;
  return [
    Math.max(-1, Math.min(1, key(right) - key(left) + analog + b(15) - b(14))),
    Math.max(b(7), b(0), key(gas)),
    Math.max(b(6), b(1), key(brake)),
    Math.max(b(2), key(slide)),
    Math.max(b(6), key(second ? "Slash" : "KeyR")),
    Math.max(
      -1,
      Math.min(
        1,
        key(brake) - key(gas) + (b(13) - b(12)) +
          (Math.abs(y) > .14 ? y : 0),
      ),
    ),
    Math.max(b(5), key(second ? "Period" : "KeyE")),
    Math.max(b(4), key(second ? "Comma" : "KeyQ")),
    Math.atan2(Math.sin(yaw), Math.cos(yaw)) / Math.PI,
    Math.max(b(12), key(second ? "KeyN" : "Digit1")),
    Math.max(b(13), key(second ? "KeyM" : "Digit2")),
  ];
}
export class Pads {
  slots = [null, null];
  read(list) {
    const active = Array.from(list).filter((p) => p?.connected);
    for (let i = 0; i < 2; i++) {
      if (!active.some((p) => p.index === this.slots[i])) this.slots[i] = null;
    }
    for (const p of active) {
      const i = this.slots.indexOf(null);
      if (i >= 0 && !this.slots.includes(p.index)) this.slots[i] = p.index;
    }
    return this.slots.map((id) => active.find((p) => p.index === id));
  }
}

// The menu also contains a class selector. Read only the join form's code.
export function roomCode(form) {
  return form.querySelector("input").value;
}
