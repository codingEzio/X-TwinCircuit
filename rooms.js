import { restore, validate } from "./saves.js";
import { range } from "./world.js";
import { tapSlots } from "./input.js";
import { advance, race } from "./physics.js";
const rooms = new Map();
const send = (s, m) => {
  if (s.readyState === 1 && s.bufferedAmount < 65536) s.send(JSON.stringify(m));
};
const neutral = () => [0, 0, 0, 0];

export function connect(socket, code, mode, resume = false) {
  let room, seat;
  function close(reason) {
    if (!room) return;
    if (rooms.get(room.code) !== room) return;
    rooms.delete(room.code);
    clearInterval(room.timer);
    clearTimeout(room.timeout);
    for (const s of room.players) {
      if (s.readyState === 1) {
        send(s, { error: reason });
        s.close();
      }
    }
  }
  socket.onopen = () => {
    if (code) {
      room = rooms.get(code);
      if (!room || room.awaitingSave || room.players.length !== 1) {
        room = null;
        send(socket, { error: "房间不存在或已满" });
        socket.close();
        return;
      }
      seat = 1;
      room.players.push(socket);
      clearTimeout(room.timeout);
      start(room);
    } else {
      if (rooms.size >= 32) {
        send(socket, { error: "房间已满" });
        socket.close();
        return;
      }
      do {
        code = String(
          100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000,
        );
      } while (rooms.has(code));
      seat = 0;
      room = {
        mode,
        awaitingSave: resume && mode === "rpg",
        players: [socket],
        code,
        inputs: [neutral(), neutral()],
        taps: [{}, {}],
        seen: [0, 0],
        timeout: setTimeout(() => close("等待超时，请重新建房"), 600000),
      };
      rooms.set(code, room);
    }
    if (!room.awaitingSave) send(socket, { seat, code, mode: room.mode });
  };
  socket.onclose = () => close("对方已离开，请重新建房");
  socket.onmessage = ({ data }) => {
    if (!room || typeof data !== "string") return;
    if (room.awaitingSave && seat === 0) {
      if (data.length > 8192) return close("存档过大，已取消建房");
      try {
        room.saved = validate(JSON.parse(data), [0, 1]);
        room.awaitingSave = false;
        send(socket, { seat, code, mode: room.mode });
      } catch {
        close("房主存档无效，已取消建房");
      }
      return;
    }
    if (data.length > 256) return;
    let input;
    try {
      input = JSON.parse(data);
    } catch {
      return;
    }
    if (
      !Array.isArray(input) || ![4, 8, 9, 11, 13, 14].includes(input.length) ||
      !input.every((n, i) =>
        Number.isFinite(n) && n >= (i === 0 || i === 5 || i === 8 ? -1 : 0) &&
        n <= 1
      )
    ) return;
    // Preserve a tap arriving between two server ticks.
    if (input.length >= 8) {
      for (const k of tapSlots) {
        room.taps[seat][k] = Math.max(input[k], room.taps[seat][k] || 0);
      }
    }
    room.inputs[seat] = input;
    room.seen[seat] = performance.now();
  };
}
function start(room) {
  const state = race(room.mode);
  if (room.saved) restore(state, room.saved);
  let last = performance.now();
  room.timer = setInterval(() => {
    const now = performance.now();
    const inputs = room.inputs.map((v, i) =>
      now - room.seen[i] > 350
        ? neutral()
        : v.map((n, k) => Math.max(n, room.taps[i][k] ?? -1))
    );
    advance(state, inputs, (now - last) / 1000);
    room.taps = [{}, {}];
    last = now;
    room.players.forEach((player, seat) =>
      send(player, { state: visibleState(state, seat), inputs })
    );
  }, 1000 / 60);
}

// Each player receives the shared party and local encounters. Keep a margin
// above the renderer cutoff so approaching enemies can interpolate smoothly.
export function visibleState(state, seat) {
  if (state.mode !== "rpg") return state;
  const q = state.quest;
  const near = (p) => range(q.heroes[seat], p) < 68;
  return {
    ...state,
    quest: {
      ...q,
      foes: q.foes.filter(near),
      fallen: q.fallen.filter(near),
      hazards: q.hazards.filter(near),
      // The host persists even distant, uncollected loot.
      drops: seat === 0 ? q.drops : q.drops.filter(near),
    },
  };
}
