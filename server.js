import { connect } from "./rooms.js";
const files = new Map(
  [
    "index.html",
    "main.js",
    "camera.js",
    "hud.js",
    "controller.js",
    "assets/kernels.wasm",
    "kernels.js",
    "physics.js",
    "input.js",
    "scene.js",
    "realm.js",
    "world.js",
    "island.js",
    "compass.js",
    "quest.js",
    "adventure.js",
    "saves.js",
    "slots.js",
    "village.js",
    "journal.js",
    "equipment.js",
    "feedback.js",
    "assets/Lich.glb",
    "abbey.js",
    "assets/Paladin.glb",
    "assets/Knight.glb",
    "assets/Mage.glb",
    "assets/Revenant.glb",
    "style.css",
    "three.module.js",
    "three.core.js",
    "LICENSE",
  ].map(
    (f) => [
      "/" + f,
      f.startsWith("three.") ? "node_modules/three/build/" + f : f,
    ],
  ),
);
for (
  const path of [
    "loaders/GLTFLoader.js",
    "utils/SkeletonUtils.js",
    "utils/BufferGeometryUtils.js",
  ]
) files.set("/" + path, "node_modules/three/examples/jsm/" + path);
export function handle(req) {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path === "/health") return Response.json({ ok: true });
  if (path === "/socket") {
    if (
      req.headers.get("upgrade") !== "websocket" ||
      (req.headers.has("origin") && req.headers.get("origin") !== url.origin)
    ) return new Response(null, { status: 403 });
    const { response, socket } = Deno.upgradeWebSocket(req, {
      idleTimeout: 30,
    });
    connect(
      socket,
      url.searchParams.get("room"),
      url.searchParams.get("mode") === "rpg" ? "rpg" : "race",
      url.searchParams.get("resume") === "1",
    );
    return response;
  }
  if (path === "/lan") {
    const addresses = Deno.networkInterfaces().filter((n) =>
      n.family === "IPv4" &&
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address)
    );
    const ip = (addresses.find((n) => n.name === "en0") || addresses[0])
      ?.address;
    return Response.json(ip ? "http://" + ip + ":" + url.port : "");
  }
  const file = files.get(path === "/" ? "/index.html" : path);
  if (!file) return new Response(null, { status: 404 });
  const type = file.endsWith(".wasm")
    ? "application/wasm"
    : file.endsWith(".glb")
    ? "model/gltf-binary"
    : file.endsWith(".js")
    ? "text/javascript"
    : file.endsWith(".css")
    ? "text/css"
    : file.endsWith(".html")
    ? "text/html"
    : "text/plain";
  return new Response(Deno.readFileSync(new URL(file, import.meta.url)), {
    headers: {
      "Content-Type": type.startsWith("text/")
        ? type + "; charset=utf-8"
        : type,
      "Cache-Control": "no-cache",
      "X-Frame-Options": "DENY",
    },
  });
}
if (import.meta.main) {
  const port = Number(Deno.env.get("PROJECT_PORT"));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw Error("Set PROJECT_PORT to an available TCP port (1–65535).");
  }
  Deno.serve({ hostname: "0.0.0.0", port }, handle);
}
