"""Bake the two original Mint meshes into Y-up playable GLBs (Python 3.9+)."""

from pathlib import Path
import hashlib
import json
import math
import struct
import sys
import heapq


def rotation(angles):
    x, y, z = [math.radians(a) / 2 for a in angles]
    a, b, c = map(math.sin, (x, y, z))
    u, v, w = map(math.cos, (x, y, z))
    return (
        a * v * w + u * b * c,
        u * b * w - a * v * c,
        u * v * c + a * b * w,
        u * v * w - a * b * c,
    )


def smooth(x):
    t = max(0, min(1, x))
    return t * t * (3 - 2 * t)


def rig(mage):
    # Absolute pivot locations in the original mesh's coordinate system.
    bones = {
        "Hips": (None, (0, -0.04, 0.07 if mage else 0.02)),
        "Spine": ("Hips", (0, 0.12, 0.06)),
        "Head": ("Spine", (0, 0.51, 0.06)),
    }
    for side, s in [("Right", -1), ("Left", 1)]:
        bones[side + "Arm"] = ("Spine", (0.165 * s, 0.445, 0.045 if mage else -0.025))
        elbow = (0.29 * s, 0.275, 0.09) if mage else (0.246 * s, 0.22, -0.018)
        grip = (
            ((-0.445, 0.32, 0.325) if s < 0 else (0.501, 0.435, 0.28))
            if mage
            else (0.315 * s, -0.06, 0.077)
        )
        bones[side + "Forearm"] = (side + "Arm", elbow)
        bones[side + "Hand"] = (side + "Forearm", grip)
        bones[side + "Thigh"] = ("Hips", (0.10 * s, -0.1, 0.07 if mage else 0.02))
        bones[side + "Shin"] = (
            side + "Thigh",
            (0.111 * s, -0.46, 0.095 if mage else 0.036),
        )
        bones[side + "Foot"] = (
            side + "Shin",
            (0.11 * s, -0.855, 0.06 if mage else -0.034),
        )
    if mage:
        bones["Robe"] = ("Hips", (0, 0.02, 0.07))
    else:
        for side, item in (("Right", "SwordGrip"), ("Left", "ShieldGrip")):
            bones[item] = (side + "Hand", bones[side + "Hand"][1])
    return bones


def regions(points, indices, mage):
    # Flood over the actual surface, joining duplicated UV seams. This keeps
    # hanging sleeves, skirt, scabbard and staff apart even where they overlap.
    graph = {p: set() for p in points}
    for a, b, c in zip(*[iter(indices)] * 3):
        for i, j in ((a, b), (b, c), (c, a)):
            graph[points[i]].add(points[j])
            graph[points[j]].add(points[i])
    queue = []
    for p in graph:
        x, y, z = p
        u = abs(x)
        group = None
        if mage:
            if (
                x < -0.32
                and z > 0.235 + 0.103 * min(y, 0.37)
                and abs(x + 0.416 + 0.075 * y) < 0.115
            ):
                group = "staff"
            elif u > 0.255 and y > -0.42 and (y > -0.22 or u > 0.36):
                group = "arm"
            elif u < 0.16 or y < -0.47:
                group = "body"
        elif x < -0.23 and -0.72 < y < -0.23:
            group = "scabbard"
        elif u > 0.204 and 0.17 < y < 0.36:
            group = "arm"
        elif u > 0.26 and -0.166 < y < 0.45:
            group = "arm"
        elif u < 0.13 or y < -0.26 or y > 0.57:
            group = "body"
        if group:
            queue.append((0, p, group))
    heapq.heapify(queue)
    labels = {}
    while queue:
        d, p, g = heapq.heappop(queue)
        if p in labels:
            continue
        labels[p] = g
        for q in graph[p]:
            if q not in labels:
                heapq.heappush(queue, (d + math.dist(p, q), q, g))
    return [labels.get(p, "body") for p in points]


def weights(p, group, mage):
    x, y, z = p
    u = abs(x)
    side = "Left" if x > 0 else "Right"

    def mix(a, b, f):
        t = smooth(f)
        return {a: 1 - t, b: t}

    if group == "staff":
        return {"RightHand": 1}
    if group == "scabbard":
        return {"Hips": 1}
    if group == "arm" or (0.31 < y < 0.54 and u > 0.135):
        if y > 0.305 and u < 0.255:
            return mix("Spine", side + "Arm", (u - 0.135) / 0.095)
        if mage:
            return mix(side + "Arm", side + "Forearm", (u + z * 0.35 - 0.255) / 0.135)
        if y < 0.06:
            return mix(side + "Forearm", side + "Hand", (0.06 - y) / 0.09)
        return mix(side + "Arm", side + "Forearm", (0.28 - y) / 0.13)
    if y > 0.44:
        return mix("Spine", "Head", (y - 0.46) / 0.1)
    if y > 0:
        return mix("Hips", "Spine", (y - 0.025) / 0.195)
    if mage and (y > -0.82 or u > 0.145 or z < -0.015):
        return mix("Hips", "Robe", -y / 0.5)
    if y > -0.36:
        return mix("Hips", side + "Thigh", (-y - 0.09) / 0.215 * smooth(u / 0.072))
    if y > -0.69:
        return mix(side + "Thigh", side + "Shin", (-y - 0.38) / 0.155)
    return mix(side + "Shin", side + "Foot", (-y - 0.79) / 0.11)


def bake(
    source,
    target,
    mage,
    skeleton=rig,
    segment=regions,
    skin=weights,
    motions=None,
    trim=None,
):
    data = source.read_bytes()
    end = 20 + struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:end])
    raw = bytearray(data[end + 8 :])

    def read(index, fmt):
        a = doc["accessors"][index]
        v = doc["bufferViews"][a["bufferView"]]
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return list(
            struct.iter_unpack(
                fmt, raw[start : start + a["count"] * struct.calcsize(fmt)]
            )
        )

    def add(rows, kind, ushort=False):
        raw.extend(bytes(-len(raw) % 4))
        start = len(raw)
        for row in rows:
            raw.extend(struct.pack("<" + ("H" if ushort else "f") * len(row), *row))
        doc["bufferViews"].append(
            dict(buffer=0, byteOffset=start, byteLength=len(raw) - start)
        )
        acc = dict(
            bufferView=len(doc["bufferViews"]) - 1,
            count=len(rows),
            type=kind,
            componentType=5123 if ushort else 5126,
        )
        if kind == "SCALAR":
            acc.update(min=list(rows[0]), max=list(rows[-1]))
        doc["accessors"].append(acc)
        return len(doc["accessors"]) - 1

    prim = doc["meshes"][0]["primitives"][0]
    attrs = prim["attributes"]
    pts = read(attrs["POSITION"], "<fff")
    ix = prim["indices"]
    indices = [
        i
        for (i,) in read(
            ix, "<I" if doc["accessors"][ix]["componentType"] == 5125 else "<H"
        )
    ]
    if trim:
        # Disconnect fused accessories before the skin is smoothed.
        selected = [
            tri
            for tri in zip(*[iter(indices)] * 3)
            if not any(trim(pts[j]) for j in tri)
        ]
        indices = [j for tri in selected for j in tri]
        attr = doc["accessors"][ix]
        view = doc["bufferViews"][attr["bufferView"]]
        attr["count"] = len(indices)
        attr.update(min=[min(indices)], max=[max(indices)])
        struct.pack_into(
            "<" + str(len(indices)) + ("I" if attr["componentType"] == 5125 else "H"),
            raw,
            view["byteOffset"] + attr.get("byteOffset", 0),
            *indices,
        )
    labels = segment(pts, indices, mage)
    bones = skeleton(mage)
    names = list(bones)
    ids = []
    values = []
    for p, g in zip(pts, labels):
        w = skin(p, g, mage)
        ids.append(([names.index(k) for k in w] + [0] * 4)[:4])
        values.append((list(w.values()) + [0] * 4)[:4])
    attrs.update(JOINTS_0=add(ids, "VEC4", True), WEIGHTS_0=add(values, "VEC4"))
    nodes = doc["nodes"]
    nodes[0].update(skin=0, name=target.stem)
    doc["scenes"][0]["nodes"] = [0, 1]
    floor = min(p[1] for p in pts)
    inverse = []
    for name, (parent, (x, y, z)) in bones.items():
        px, py, pz = bones[parent][1] if parent else (0, floor, 0)
        if parent:
            nodes[names.index(parent) + 1].setdefault("children", []).append(len(nodes))
        nodes.append(dict(name=name, translation=[x - px, y - py, z - pz]))
        inverse.append([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1])
    doc["skins"] = [
        dict(
            joints=list(range(1, len(nodes))),
            skeleton=1,
            inverseBindMatrices=add(inverse, "MAT4"),
        )
    ]
    doc["animations"] = []
    for title, duration, frames in (motions or clips)(mage):
        times = add([(t * duration,) for t, _ in frames], "SCALAR")
        samplers = []
        channels = []
        for i, name in enumerate(names + ["offset"]):
            move = name == "offset"
            values = [pose.get(name, (0, 0, 0)) for _, pose in frames]
            if not any(any(v) for v in values):
                continue
            output = (
                add(
                    [
                        [a + b for a, b in zip(nodes[1]["translation"], v)]
                        for v in values
                    ],
                    "VEC3",
                )
                if move
                else add([rotation(v) for v in values], "VEC4")
            )
            channels.append(
                dict(
                    sampler=len(samplers),
                    target=dict(
                        node=1 if move else i + 1,
                        path="translation" if move else "rotation",
                    ),
                )
            )
            samplers.append(dict(input=times, output=output))
        doc["animations"].append(dict(name=title, channels=channels, samplers=samplers))
    doc["buffers"][0]["byteLength"] = len(raw)
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    target.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(js) + len(raw), len(js), b"JSON")
        + js
        + struct.pack("<I4s", len(raw), b"BIN\0")
        + raw
    )


def clips(mage):
    # X lifts limbs towards +Z, Y swings around the spine. Preserve a level
    # grip on the staff and drive blade pitch separately from elbow flexion.
    def pose(
        chest=(4, 0, 0),
        right=(-16, -7, -6),
        elbow=-51,
        pitch=26,
        left=(-17, 8, 4),
        bend=-43,
        legs=(-12, 18, -6, 9),
        offset=(0, -0.017, 0),
        cast=(0, 0, 0),
        palm=(0, 0, 0),
        robe=0,
    ):
        a, b, c, d = legs
        return dict(
            Spine=chest,
            Head=(-chest[0] * 0.72, -chest[1] * 0.74, -chest[2] * 0.58),
            RightArm=cast if mage else right,
            RightForearm=(0, 0, 0) if mage else (elbow, 0, 0),
            RightHand=(0, 0, 0)
            if mage
            else ((pitch - right[0] - elbow - 90) * 0.24, 0, 0),
            SwordGrip=(
                90 + (pitch - right[0] - elbow - 90) * 0.76,
                0,
                12 if pitch < 45 else 0,
            ),
            LeftArm=palm if mage else left,
            LeftForearm=(0, 0, 0) if mage else (bend, 0, 0),
            ShieldGrip=(-bend - left[0], -20, 0),
            RightThigh=(a, 0, -4),
            LeftThigh=(c, 0, 4),
            RightShin=(b, 0, 0),
            LeftShin=(d, 0, 0),
            RightFoot=(-a - b, 0, 0),
            LeftFoot=(-c - d, 0, 0),
            Robe=(robe, 0, 0),
            offset=offset,
        )

    idle = pose()
    yield (
        "Idle",
        3.3,
        [
            (0, idle),
            (
                0.5,
                pose(
                    (1, -4, 1),
                    elbow=-55,
                    bend=-46,
                    offset=(0, -0.009, 0),
                    palm=(-4, 0, 1),
                ),
            ),
            (1, idle),
        ],
    )
    for title, dir, side in [
        ("Running_A", 1, 0),
        ("Walking_Backwards", -1, 0),
        ("Running_Strafe_Left", 1, 1),
        ("Running_Strafe_Right", 1, -1),
    ]:
        frames = []
        for j in range(9):
            u = j * math.pi / 4
            stride = math.cos(u) * dir
            f = 0.28 if mage else 1

            def leg(s):
                knee = 21 + max(0, math.sin(u) * s) * 48
                return ((s * stride * (16 if side else 34) - knee * 0.54) * f, knee * f)

            frame = pose(
                (10 * dir, 10 * stride, -side * 6),
                (-22 - 22 * stride, -10, -8),
                -50,
                28 - 14 * stride,
                (-19 + 19 * stride, 10, 7),
                -46,
                (*leg(-1), *leg(1)),
                (0, 0.022 * math.cos(2 * u), 0),
                (-5 * stride, -4 * stride, 0),
                (9 * stride, 4 * stride, 0),
                5 + 3 * stride,
            )
            for key, s in [("RightThigh", -1), ("LeftThigh", 1)]:
                frame[key] = (*frame[key][:2], s * (5 + side * stride * 22 * f))
            frames.append((j / 8, frame))
        yield title, 0.84 if dir < 0 else 0.61, frames
    brace = pose(
        (9, -18, 0),
        (-12, -9, -8),
        -56,
        22,
        (-49, -16, 4),
        -48,
        (-30, 44, -13, 23),
        (0, -0.068, 0),
        (-7, 14, 0),
        (-14, -28, 4),
    )
    recoil = pose(
        (-8, -11, 4),
        (-14, -13, -12),
        -57,
        13,
        (-24, -14, 3),
        -66,
        (-32, 48, -23, 31),
        (0, -0.09, -0.09),
        (-6, 5, 0),
        (-8, -19, 7),
    )
    yield "Blocking", 1, [(0, brace), (1, brace)]
    yield "Block_Hit", 0.14, [(0, brace), (0.32, recoil), (1, brace)]
    yield (
        "Hit_A",
        0.21,
        [
            (0, idle),
            (
                0.32,
                pose(
                    (-20, 17, -7),
                    right=(9, -8, -14),
                    elbow=-19,
                    pitch=60,
                    bend=-18,
                    offset=(0, -0.042, -0.09),
                    palm=(7, 13, 6),
                ),
            ),
            (1, idle),
        ],
    )
    tuck = pose(
        (48, 0, 0),
        (-70, 8, -6),
        -65,
        71,
        (-61, -14, 3),
        -52,
        (-101, 126, -78, 104),
        (0, -0.15, 0),
        (-21, 16, 0),
        (-22, -25, 4),
        -24,
    )
    yield "Dodge_Forward", 56 / 120, [(0, idle), (0.24, tuck), (0.73, tuck), (1, idle)]
    yield (
        "Death_A",
        0.84,
        [
            (0, idle),
            (0.32, recoil),
            (
                0.78,
                pose(
                    (-89, 1, 0),
                    (-13, -2, -42),
                    -6,
                    34,
                    (-5, 8, 44),
                    -6,
                    (-82, 13, -87, 8),
                    (0, -0.74, -0.11),
                    robe=-86,
                ),
            ),
            (
                1,
                pose(
                    (-87, 0, 0),
                    (0, 0, -43),
                    -4,
                    80,
                    (0, 0, 44),
                    -6,
                    (-93, 9, -91, 6),
                    (0, -0.76, -0.13),
                    robe=-88,
                ),
            ),
        ],
    )
    yield (
        "Spellcast_Raise",
        0.375,
        [
            (0, idle),
            (
                0.45,
                pose(
                    (-8, 8, 2),
                    (-88, 0, -16),
                    -39,
                    -12,
                    (-76, 13, 8),
                    -38,
                    cast=(-34, 0, -8),
                    palm=(-37, 0, 12),
                ),
            ),
            (1, idle),
        ],
    )
    if mage:
        yield (
            "Spellcast_Shoot",
            0.5,
            [
                (0, idle),
                (0.18, pose((-7, -16, 2), cast=(-18, -10, 0), palm=(-11, 4, 0))),
                (
                    22 / 60,
                    pose(
                        (13, 18, 0),
                        cast=(6, 18, -3),
                        palm=(-16, -29, 6),
                        offset=(0, -0.036, 0.08),
                    ),
                ),
                (0.59, pose((9, 15, 2), cast=(2, 16, -2), palm=(-9, -18, 3))),
                (1, idle),
            ],
        )
        return
    lunge = dict(legs=(-37, 37, 1, 14), offset=(0, -0.085, 0.135))
    for name, ticks, contact, wind, hit, follow in [
        (
            "Slice_Horizontal",
            48,
            18,
            pose((0, -31, -5), (-40, -42, -31), -38, 38),
            pose((7, 19, 0), (-71, -2, -7), -18, 82, **lunge),
            pose((8, 39, 5), (-59, 27, -3), -33, 86, **lunge),
        ),
        (
            "Stab",
            48,
            18,
            pose((0, -18, 0), (22, 5, -8), -80, 82),
            pose((11, 22, 1), (-92, -7, 0), -8, 79, **lunge),
            pose((14, 24, 2), (-88, -8, 0), -16, 77, **lunge),
        ),
        (
            "Chop",
            66,
            31,
            pose((-12, -11, -7), (-125, 4, -9), -39, -32),
            pose((14, 12, 0), (-85, 0, -3), -13, 72, **lunge),
            pose((23, 19, 4), (-53, 0, 0), -17, 101, **lunge),
        ),
    ]:
        t = contact / ticks
        yield (
            "1H_Melee_Attack_" + name,
            ticks / 120,
            [(0, idle), (t * 0.52, wind), (t, hit), (t + 0.2, follow), (1, idle)],
        )


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    for dep in json.loads((root / "requirements.json").read_text())["dependencies"]:
        if dep["package"] not in (
            "Mint Female Knight in Armor",
            "Mint Female Sorceress",
        ):
            continue
        source = Path(sys.argv[1]) / (dep["source"].split("/")[-1] + ".glb")
        if (
            "sha256:" + hashlib.sha256(source.read_bytes()).hexdigest()
            != dep["version"]
        ):
            raise ValueError(source)
        bake(source, root / dep["files"][0], dep["package"].endswith("Sorceress"))
