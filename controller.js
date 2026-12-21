// Standard Gamepad edges stay separate from held gameplay input. A held
// confirm button must not also trigger a jump in the first frame of play.
export class Buttons {
  previous = 0;
  released = false;
  exitSince = null;
  menuStickReady = true;
  sample(pad, menu = false) {
    let down = 0;
    pad?.buttons.forEach((b, i) => {
      if (b.pressed || b.value > .5) down |= 1 << i;
    });
    // Ignore movement carried over from combat until the stick returns to center.
    if (!menu) this.menuStickReady = false;
    else if (Math.hypot(pad?.axes[0] || 0, pad?.axes[1] || 0) < .35) {
      this.menuStickReady = true;
    }
    const [x, y] = menu && this.menuStickReady ? (pad?.axes ?? []) : [];
    if (y < -.62) down |= 1 << 12;
    if (y > .62) down |= 1 << 13;
    if (x < -.62) down |= 1 << 14;
    if (x > .62) down |= 1 << 15;
    const edge = down & ~this.previous;
    this.previous = down;
    if (!(down & 1)) this.released = true;
    return (i) => !!(edge & (1 << i));
  }
  exitHeld(pad, now) {
    if (!pad?.buttons[9]?.pressed) {
      this.exitSince = null;
      return false;
    }
    this.exitSince ??= now;
    return now - this.exitSince > 850;
  }
}

export function menuPad(edge, waiting, adventure, changeJourney) {
  const get = (id) => document.getElementById(id);
  if (waiting) {
    if (edge(1)) get("cancel").click();
    return;
  }
  const code = document.querySelector("form input");
  const items = [
    get("solo"),
    get("local"),
    get("host"),
    code,
    document.querySelector("form button"),
  ];
  const index = items.indexOf(document.activeElement);
  if (edge(4) || edge(5)) get(adventure ? "race" : "adventure").click();
  if (edge(2) && adventure) get("mage").click();
  if (index !== 3 && adventure && (edge(14) || edge(15))) {
    changeJourney(edge(14) ? -1 : 1);
    return;
  }
  if (index === 3) {
    if (edge(1)) {
      code.value = "";
      items[2].focus();
      return;
    }
    const prefix = code.value.slice(0, -1);
    const digit = Number(code.value.slice(-1) || 0);
    if (edge(12) || edge(13)) {
      code.value = prefix + ((digit + (edge(12) ? 1 : 9)) % 10);
    }
    if (edge(14)) code.value = prefix;
    if (edge(15) || edge(0)) {
      if (code.value.length === 6) items[4].focus();
      else code.value += "0";
    }
    return;
  }
  if (edge(12) || edge(13)) {
    const next = index < 0
      ? (edge(12) ? 4 : 0)
      : (index + (edge(12) ? 4 : 1)) % items.length;
    items[next].focus();
  } else if (edge(0)) items[Math.max(0, index)].click();
}
