//! The local and LAN simulations use the same fixed-step character controller.
use std::cell::Cell;
use std::f64::consts::PI;

const HZ: f64 = 120.0;
const ROLL_TICKS: u32 = 56;

// The return block is consumed synchronously before stepping another player.
thread_local! {static RESULT:Cell<[f64;10]>=const {Cell::new([0.0;10])};}

#[no_mangle]
pub extern "C" fn advance_runner(
    mut x: f64,
    mut z: f64,
    mut yaw: f64,
    mut aim: f64,
    mut height: f64,
    mut vertical: f64,
    mut roll_x: f64,
    mut roll_z: f64,
    right: f64,
    forward: f64,
    camera: f64,
    radius: f64,
    free: bool,
    guard: bool,
    broken: bool,
    attacking: bool,
    strike: bool,
    sprint: bool,
    jump: bool,
    roll: u32,
) -> *const f64 {
    let (sin, cos) = camera.sin_cos();
    let dx = right * cos - forward * sin;
    let dz = right * sin + forward * cos;
    let magnitude = (dx * dx + dz * dz).sqrt();
    let moving = magnitude > 0.12;
    let running = sprint && moving && !attacking && !guard && !broken && roll == 0;
    let mut travel = 0.0;
    if !attacking {
        aim = if free && moving && !guard && !broken {
            dx.atan2(dz)
        } else {
            PI - camera
        };
    }
    if jump && height == 0.0 && !guard && !broken && roll == 0 {
        vertical = 8.15;
    }
    if vertical != 0.0 || height > 0.0 {
        vertical -= 23.0 / HZ;
        height = (height + vertical / HZ).max(0.0);
        if height == 0.0 {
            vertical = 0.0;
        }
    }
    if roll > 0 {
        if roll == ROLL_TICKS {
            (roll_x, roll_z) = if moving {
                (dx / magnitude, dz / magnitude)
            } else {
                aim.sin_cos()
            };
        }
        let stride = 0.027 + 0.088 * (PI * f64::from(roll) / f64::from(ROLL_TICKS)).sin();
        x += roll_x * stride;
        z += roll_z * stride;
        yaw = roll_x.atan2(roll_z);
    } else {
        let speed = if broken {
            1.0
        } else if guard {
            3.7
        } else if attacking {
            4.9
        } else if running {
            10.65
        } else {
            6.6
        };
        if moving {
            let step = speed / HZ / magnitude.max(1.0);
            x += dx * step;
            z += dz * step;
            travel = magnitude * step;
        }
        // Turn via the shortest arc, but face the strike on its first tick.
        if !free || guard || strike || attacking {
            yaw = aim;
        } else if moving {
            let delta = (aim - yaw + PI).rem_euclid(2.0 * PI) - PI;
            yaw += delta * 0.22;
        }
    }
    let distance_squared = x * x + z * z;
    if distance_squared > radius * radius {
        let scale = radius / distance_squared.sqrt();
        x *= scale;
        z *= scale;
    }
    RESULT.with(|out| {
        out.set([
            x,
            z,
            yaw,
            aim,
            height,
            vertical,
            roll_x,
            roll_z,
            travel,
            f64::from(u8::from(running)),
        ]);
        out.as_ptr().cast()
    })
}
