import { battle, quest } from "./quest.js";
export const step = 1 / 120,
  radius = 47,
  straight = 146,
  length = 2 * straight + 2 * Math.PI * radius;
export function track(distance) {
  const d = ((distance % length) + length) % length;
  const flip = d >= length / 2;
  const t = flip ? d - length / 2 : d;
  const a = Math.max(0, t - straight) / radius;
  const x = radius * (1 - Math.cos(a)),
    z = -Math.min(t, straight) - radius * Math.sin(a);
  return flip ? [2 * radius - x, -straight - z, Math.PI + a] : [x, z, a];
}
export function locate(x, z) {
  const dx = x - radius, dz = z - Math.min(0, Math.max(-straight, z));
  const angle = Math.atan2(dz, dx);
  const d = z < -straight
    ? straight + (angle + Math.PI) * radius
    : z > 0
    ? length / 2 + straight + angle * radius
    : x < radius
    ? -z
    : length / 2 + straight + z;
  return [d, Math.hypot(dx, dz) - radius];
}
export function vehicle(i) {
  return {
    x: i ? 2.4 : -2.4,
    z: 0,
    yaw: 0,
    v: 0,
    d: 0,
    progress: 0,
    finish: 0,
  };
}
function drive(car, [steer, gas, brake, slide, , , boost], hero) {
  if (car.finish) return;
  const [before, offset] = locate(car.x, car.z);
  const drag = Math.abs(offset) > 8 ? .95 : .23;
  if (slide && Math.abs(steer) > .2 && car.v > 9) {
    hero.nitro = Math.min(3, hero.nitro + step * .45);
  }
  if (boost && hero.nitro >= 1 && !hero.charge) {
    hero.nitro--;
    hero.charge = 145;
  }
  if (hero.charge) hero.charge--;
  const accel = (hero.charge ? 34 : 0) + gas * 14 -
    brake * (car.v > 0 ? 29 : 7);
  car.v = Math.max(
    -10,
    Math.min(
      hero.charge ? 72 : 53,
      car.v + (accel - car.v * (drag + slide * 1.8)) * step,
    ),
  );
  car.yaw += steer * Math.sign(car.v) *
    Math.min(Math.abs(car.v) * .22, 2.1 - Math.abs(car.v) * .018) *
    (1 + .5 * slide) * step;
  car.x += Math.sin(car.yaw) * car.v * step;
  car.z -= Math.cos(car.yaw) * car.v * step;
  const [after, edge] = locate(car.x, car.z);
  if (Math.abs(edge) > 11) {
    const [x, z] = track(after);
    car.x = x + (car.x - x) * 11 / Math.abs(edge);
    car.z = z + (car.z - z) * 11 / Math.abs(edge);
    car.v *= .97;
  }
  let delta = after - before;
  if (delta > length / 2) delta -= length;
  if (delta < -length / 2) delta += length;
  car.progress += delta;
  car.d = after;
}
export function race(mode = "race", seats = [0, 1]) {
  const q = quest();
  q.heroes.forEach((h, i) => h.active = mode === "rpg" && seats.includes(i));
  return {
    mode,
    seats,
    quest: q,
    cars: [vehicle(0), vehicle(1)],
    ticks: -360,
    rest: 0,
  };
}
export function advance(state, inputs, seconds) {
  state.rest += Math.min(seconds, .25);
  while (state.rest + 1e-10 >= step) {
    state.rest -= step;
    state.ticks++;
    const q = state.quest;
    if (state.mode === "rpg") {
      battle(q, inputs);
      continue;
    }
    if (state.ticks <= 0) continue;
    state.cars.forEach((c, i) => {
      if (!state.seats.includes(i)) return;
      drive(c, inputs[i], q.heroes[i]);
      if (!c.finish && c.progress >= 3 * length) {
        c.finish = state.ticks * step;
        c.v = 0;
      }
    });
  }
}
