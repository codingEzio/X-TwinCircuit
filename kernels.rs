//! Allocation-free kernels. One synchronous call per block, never per sample.
//! No external crates, allocator, JS imports or browser-specific dependencies.
mod motor;
use core::cell::RefCell;

// Thread-local scratch lives for the lifetime of this Wasm instance.
// The client copies each output block before requesting the next one.
const PIXELS: usize = 1024 * 1024;
thread_local! {
 static IMAGE: RefCell<[u32; PIXELS]> = const { RefCell::new([0; PIXELS]) };
 static AUDIO: RefCell<[f32; 24000]> = const { RefCell::new([0.; 24000]) };
}

fn random(seed: &mut u32) -> u32 {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 17;
    *seed ^= *seed << 5;
    *seed
}

#[no_mangle]
pub extern "C" fn stone(count: usize, mut seed: u32) -> *const u32 {
    IMAGE.with_borrow_mut(|buf| {
        for pixels in buf[..count.min(PIXELS)].chunks_mut(4) {
            let value = random(&mut seed);
            for (pixel, gray) in pixels.iter_mut().zip(value.to_le_bytes()) {
                *pixel = 0xff000000 | u32::from(gray) * 0x010101;
            }
        }
        buf.as_ptr()
    })
}

// Two filtered noise bands and a pitch-dropping resonator. Interpolating
// coefficients per sample keeps footfalls, cloth and landing thuds click-free.
#[no_mangle]
pub extern "C" fn foley(
    samples: usize,
    mut seed: u32,
    cutoff: f32,
    body: f32,
    pitch: f32,
) -> *const f32 {
    AUDIO.with_borrow_mut(|buf| {
        let n = samples.min(buf.len());
        let (mut low, mut mid, mut phase) = (0.0, 0.0, 0.0);
        for (i, sample) in buf[..n].iter_mut().enumerate() {
            let t = i as f32 / n as f32;
            let tail = 1.0 - t;
            let white = random(&mut seed) as i32 as f32 / 2147483648.;
            low += 0.038 * (white - low);
            mid += (0.05 + cutoff * tail) * (white - mid);
            phase += pitch * (0.5 + tail * tail);
            if phase >= 1.0 {
                phase -= 1.0
            }
            let x = phase * 2.0 - 1.0;
            let wave = 4.0 * x * (1.0 - x.abs());
            let envelope = (t * 70.0).min(1.0) * tail * tail * tail;
            *sample = (mid - low + body * (wave + low)) * envelope;
        }
        buf.as_ptr()
    })
}
