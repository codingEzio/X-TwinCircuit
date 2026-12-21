// Block-oriented Rust DSP and image generation. The GL renderer uploads the
// image synchronously, so the next call can reuse its scratch memory.
const source = new URL("./assets/kernels.wasm", import.meta.url);
const bytes = source.protocol === "file:"
  ? await Deno.readFile(source)
  : await (await fetch(source)).arrayBuffer();
const { instance: { exports: kernel } } = await WebAssembly.instantiate(bytes);
export function stoneNoise(size) {
  const pointer = kernel.stone(size * size, 537 + size);
  return new ImageData(
    new Uint8ClampedArray(kernel.memory.buffer, pointer, size * size * 4),
    size,
    size,
  );
}
export function renderFoley(context, duration, cutoff, body, hz, seed) {
  const rate = 24000, count = Math.round(rate * duration);
  const buffer = context.createBuffer(1, count, rate);
  const pointer = kernel.foley(count, seed, cutoff, body, hz / rate);
  buffer.copyToChannel(
    new Float32Array(kernel.memory.buffer, pointer, count),
    0,
  );
  return buffer;
}

// Reuse one view onto the Rust result block across both local seats and rooms.
let result;
export function advanceRunner(
  h,
  right,
  forward,
  yaw,
  radius,
  free,
  sprint,
  jump,
  strike,
) {
  const pointer = kernel.advance_runner(
    h.x,
    h.z,
    h.yaw,
    h.aim ?? 0,
    h.height,
    h.vertical,
    h.rollX,
    h.rollZ,
    right,
    forward,
    yaw,
    radius,
    +!!free,
    +h.guard,
    +!!h.breakTime,
    +!!h.attack,
    +!!strike,
    +!!sprint,
    +(!!jump && !h.jumpHeld),
    h.evade,
  );
  if (
    !result || result.buffer !== kernel.memory.buffer ||
    result.byteOffset !== pointer
  ) {
    result = new Float64Array(kernel.memory.buffer, pointer, 10);
  }
  h.jumpHeld = !!jump;
  if (h.height > 0 && !result[4]) h.landings++;
  h.x = result[0];
  h.z = result[1];
  h.yaw = result[2];
  h.aim = result[3];
  h.height = result[4];
  h.vertical = result[5];
  h.rollX = result[6];
  h.rollZ = result[7];
  const travel = result[8];
  h.moving = travel > 0;
  h.sprinting = !!result[9];
  if (h.moving && !h.height) {
    h.stride += travel;
    if (h.stride >= (h.sprinting ? 2.48 : 1.93)) {
      h.steps++;
      h.stride = 0;
    }
  }
}
