"""Bake the two CC0 Mint enemies with weapons, cloth and authored combat actions."""

from rig_heroes import bake, smooth
from pathlib import Path
from math import sin, cos, pi
import sys
import json
import hashlib


def skeleton(lich):
    bones = {
        "Hips": (None, (0, -0.03, -0.08)),
        "Spine": ("Hips", (0, 0.12, -0.06)),
        "Head": ("Spine", (0, 0.57, -0.01)),
        "Cape": ("Hips", (0, 0.26, -0.22)),
    }
    for s, k in [(-1, "R"), (1, "L")]:
        bones[k + "Arm"] = ("Spine", (0.233 * s, 0.5, -0.06))
        bones[k + "Elbow"] = (k + "Arm", (0.31 * s, 0.211, -0.04))
        if not lich:
            bones[k + "Hip"] = ("Hips", (0.16 * s, -0.08, -0.044))
            bones[k + "Knee"] = (k + "Hip", (0.19 * s, -0.405, -0.032))
    return bones


def trim_sheath(point):
    x, y, z = point
    return -0.4 < x < -0.24 and -0.165 < y < 0.01 and -0.215 < z < -0.106


def labels(points, indices, lich):
    # Smooth transitions on the welded mesh without blending through open space.
    g = {p: set() for p in points}
    for a, b, c in zip(*[iter(indices)] * 3):
        for i, j in ((a, b), (b, c), (c, a)):
            g[points[i]].add(points[j])
            g[points[j]].add(points[i])
    table = {p: weight(p, lich) for p in g}
    for _ in range(3):
        updated = {}
        for p, ns in g.items():
            acc = {}
            for n in ns | {p}:
                for k, v in table[n].items():
                    acc[k] = acc.get(k, 0) + v
            top = sorted(acc.items(), key=lambda item: (-item[1], item[0]))[:4]
            total = sum(v for _, v in top)
            updated[p] = {k: v / total for k, v in top}
        table = updated
    return [table[p] for p in points]


def weight(p, lich):
    x, y, z = p
    u = abs(x)
    k = "R" if x < 0 else "L"

    def blend(a, b, f):
        w = smooth(f)
        return {a: 1 - w, b: w}

    if lich:
        if x < -0.28 and (
            z > 0.16 + 0.28 * y
            or abs(x + 0.405 + 0.055 * y) < 0.047
            and abs(z - 0.32 - 0.39 * y) < 0.066
        ):
            return {"RElbow": 1}
        if y < 0.38 and u > 0.24 and y > -0.61 and z > -0.20:
            return blend("Spine", k + "Arm", (u - 0.24) / 0.11)
        if y < 0.11:
            return blend("Hips", "Cape", (0.11 - y) / 0.62)
    else:
        if -0.19 < y < 0.05 and x < -0.18 and z < -0.16:
            return {"Hips": 1}
        if y < 0.43 and z < -0.185:
            return blend("Spine", "Cape", (0.43 - y) / 0.28)
        if (
            (x < -0.302 and -0.73 < y < 0.14 and z > -0.09)
            or (x > 0.298 and z > 0.123 and -0.28 < y < 0.411)
            or (x > 0.45 and y < 0.35)
        ):
            return {k + "Elbow": 1}
        if -0.12 < y < 0.51 and u > 0.174:
            arm = smooth((u - 0.174) / 0.097)
            forearm = smooth((0.31 - y) / 0.15)
            return {
                "Spine": 1 - arm,
                k + "Arm": arm * (1 - forearm),
                k + "Elbow": arm * forearm,
            }
        if y < -0.06:
            if z > 0.122 and u < 0.12:
                return {"Hips": 1}
            if y < -0.30:
                return blend(k + "Hip", k + "Knee", (-y - 0.30) / 0.18)
            return blend("Hips", k + "Hip", (-y - 0.06) / 0.23 * smooth(u / 0.10))
    if y > 0.49:
        return blend("Spine", "Head", (y - 0.51) / 0.124)
    return blend("Hips", "Spine", (y - 0.01) / 0.25)


def motions(lich):
    def pose(
        lean=5,
        turn=0,
        arm=-9,
        sweep=0,
        elbow=-12,
        shield=-12,
        lift=0,
        step=0,
        cape=0,
        forward=0,
    ):
        return dict(
            Spine=(lean, turn, 0),
            Head=(-lean * 0.54, -turn * 0.72, 0),
            RArm=(0 if lich else arm, 0 if lich else sweep, 0 if lich else -6),
            RElbow=(elbow if not lich else 0, 0, 0),
            LArm=(shield, 0, 3),
            LElbow=(-9, 0, 0),
            RHip=(step - 11, 0, 0),
            LHip=(-step - 11, 0, 0),
            RKnee=(11 + max(0, -step), 0, 0),
            LKnee=(11 + max(0, step), 0, 0),
            Cape=(cape, 0, 0),
            offset=(0, lift, forward),
        )

    idle = pose()
    yield (
        "Idle",
        2.7,
        [
            (0, idle),
            (0.5, pose(1, -6, -14, 2, -14, -9, 0.02 if not lich else 0.09, cape=3)),
            (1, idle),
        ],
    )
    frames = []
    for i in range(13):
        a = 2 * pi * i / 12
        v = sin(a)
        frames.append(
            (
                i / 12,
                pose(
                    12,
                    8 * v,
                    -14 - 13 * v,
                    0,
                    -20,
                    -20 + 14 * v,
                    0.03 * cos(2 * a) + (0.088 if lich else 0),
                    27 * v,
                    8 + 2 * v,
                ),
            )
        )
    yield "Advance", 0.72, frames
    for name, wind, impact, follow in [
        (
            "Cleave",
            pose(-10, -33, -86, -21, -35, -4, 0.01),
            pose(17, 22, -71, 38, 3, -10, -0.05, 8, 8, 0.19),
            pose(26, 29, -41, 44, 2, -5, -0.09, 8, 12, 0.22),
        ),
        (
            "Slash",
            pose(5, -38, -31, -35, -25, -8),
            pose(6, 22, -50, 41, -9, -15, -0.03, 4, 6, 0.18),
            pose(8, 34, -41, 53, -16, -15, -0.04, 3, 8, 0.19),
        ),
        (
            "Invoke",
            pose(-8, -14, -64, -10, -22, -54, 0.17),
            pose(12, 12, 8, 8, 10, -74, 0.08),
            pose(8, 6, 9, 11, 4, -55, 0.04),
        ),
    ]:
        if lich != (name == "Invoke"):
            continue
        yield (
            name,
            1,
            [
                (0, idle),
                (0.4, wind),
                (0.54, wind),
                (0.72, impact),
                (0.81, follow),
                (1, idle),
            ],
        )
    hit = pose(-21, 19, 11, -7, -15, -5, -0.04, 8, -5, -0.08)
    yield (
        "Stagger",
        0.32,
        [
            (0, idle),
            (0.18, hit),
            (0.48, pose(-12, 10, 5, -3, -8, -2, -0.08, 10)),
            (1, idle),
        ],
    )
    down = dict(
        idle,
        Hips=(-87, 0, 0),
        Spine=(2, 0, 0),
        Head=(7, 0, 0),
        offset=(0, -0.66, -0.28),
        RArm=(0, 0, 0 if lich else -32),
        LArm=(0, 0, 32),
    )
    yield (
        "Collapse",
        0.72,
        [
            (0, idle),
            (0.18, hit),
            (0.52, dict(hit, Hips=(-43, 0, 0), offset=(0, -0.28, -0.15))),
            (1, down),
        ],
    )


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    for dep in json.loads((root / "requirements.json").read_text())["dependencies"]:
        if dep.get("rig") != "legion":
            continue
        source = Path(sys.argv[1]) / (dep["source"].split("/")[-1] + ".glb")
        if (
            "sha256:" + hashlib.sha256(source.read_bytes()).hexdigest()
            != dep["version"]
        ):
            raise ValueError(source)
        bake(
            source,
            root / dep["files"][0],
            "lich" in source.name,
            skeleton,
            labels,
            lambda p, w, m: w,
            motions,
            trim_sheath if "armored" in source.name else None,
        )
