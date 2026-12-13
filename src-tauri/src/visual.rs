//! Local analysis of the visible PoE 2 window. No frame leaves this module.
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Point {
    id: &'static str,
    x: i32,
    y: i32,
}

#[cfg(target_os = "linux")]
pub mod linux {
    use super::{Point, detect};
    use std::process::{Command, Stdio};
    use std::sync::Mutex;

    static CAPTURE: Mutex<()> = Mutex::new(());

    fn props(args: &[&str]) -> Option<String> {
        let output = Command::new("/usr/bin/timeout")
            .args(["1", "/usr/bin/xprop"])
            .args(args)
            .stdin(Stdio::null())
            .output()
            .ok()?;
        output
            .status
            .success()
            .then(|| String::from_utf8_lossy(&output.stdout).into_owned())
    }

    fn active_game() -> Option<String> {
        let active = props(&["-root", "_NET_ACTIVE_WINDOW"])?;
        let xid = active.split_whitespace().last()?.strip_prefix("0x")?;
        let id = u32::from_str_radix(xid, 16).ok()?;
        // Zero would tell x11grab to capture the root window.
        if id == 0 {
            return None;
        }
        let hex = format!("0x{id:x}");
        let state = props(&["-id", &hex, "WM_CLASS", "_NET_WM_STATE"])?;
        let mut lines = state.lines();
        let classes = lines.next()?.strip_prefix("WM_CLASS(STRING) = ")?;
        if classes != "\"steam_app_2694490\", \"steam_app_2694490\""
            || !lines.any(|l| l.contains("_NET_WM_STATE_FOCUSED"))
        {
            return None;
        }
        Some(id.to_string())
    }

    // Optional adapter for Linux Steam on X11/XWayland. Window ID and display
    // are resolved locally, never accepted as parameters from the webview.
    pub fn scan() -> Result<Vec<Point>, &'static str> {
        let _guard = CAPTURE.try_lock().map_err(|_| "busy")?;
        let display = std::env::var("DISPLAY").map_err(|_| "unsupported")?;
        if display.len() < 2
            || !display.starts_with(':')
            || !display[1..]
                .bytes()
                .all(|b| b.is_ascii_digit() || b == b'.')
            || !["/usr/bin/timeout", "/usr/bin/ffmpeg", "/usr/bin/xprop"]
                .iter()
                .all(|p| std::path::Path::new(p).is_file())
        {
            return Err("unsupported");
        }
        let id = active_game().ok_or("unfocused")?;
        let out = Command::new("/usr/bin/timeout")
            .args([
                "-k",
                "1",
                "2",
                "/usr/bin/ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-f",
                "x11grab",
                "-window_id",
                &id,
                "-draw_mouse",
                "0",
                "-i",
                &display,
                "-frames:v",
                "1",
                "-threads",
                "1",
                "-vf",
                "scale=-2:1080:flags=bilinear",
                "-pix_fmt",
                "rgb24",
                "-c:v",
                "ppm",
                "-f",
                "image2pipe",
                "pipe:1",
            ])
            .env_remove("FFREPORT")
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .map_err(|_| "unavailable")?;
        if !out.status.success() {
            return Err("unavailable");
        }
        if active_game().as_ref() != Some(&id) {
            return Err("unfocused");
        }
        detect(&out.stdout)
    }
}

#[cfg(any(target_os = "linux", test))]
fn detect(ppm: &[u8]) -> Result<Vec<Point>, &'static str> {
    // ffmpeg's P6 encoder always emits this 3-line header.
    let mut header = ppm.splitn(4, |&b| b == b'\n');
    if header.next() != Some(b"P6") {
        return Err("frame");
    }
    let dims = std::str::from_utf8(header.next().ok_or("frame")?).map_err(|_| "frame")?;
    let (sw, sh) = dims.split_once(' ').ok_or("frame")?;
    let w = sw.parse::<usize>().map_err(|_| "frame")?;
    let h = sh.parse::<usize>().map_err(|_| "frame")?;
    if !(640..=5120).contains(&w) || h != 1080 || header.next() != Some(b"255") {
        return Err("frame");
    }
    let data = header.next().ok_or("frame")?;
    if data.len() != 3 * w * h {
        return Err("frame");
    }
    let mut mask = vec![0u8; w * h];
    for (i, p) in data.chunks_exact(3).enumerate() {
        let [r, g, b] = [p[0] as i32, p[1] as i32, p[2] as i32];
        mask[i] = if r >= 135 && r > g + 44 && g > b + 15 && b < 95 && 4 * g > r && 4 * g < 3 * r {
            1
        } else if b > 105 && b > r + 38 && g > r + 10 && b > g + 8 {
            2
        } else {
            0
        };
    }
    let mut stack = Vec::new();
    let mut points = Vec::new();
    for start in 0..mask.len() {
        let color = mask[start];
        if color == 0 {
            continue;
        }
        stack.push(start);
        mask[start] = 0;
        let (mut left, top) = (start % w, start / w);
        let (mut right, mut bottom) = (left, top);
        let (mut total, mut luminous, mut sum_y, mut teal) = (0usize, 0usize, 0usize, 0usize);
        while let Some(pos) = stack.pop() {
            let (x, y) = (pos % w, pos / w);
            left = left.min(x);
            right = right.max(x);
            bottom = bottom.max(y);
            total += 1;
            sum_y += y;
            let rgb = &data[3 * pos..3 * pos + 3];
            if rgb[0] > 160 || rgb[2] > 201 {
                luminous += 1;
            }
            if rgb[0] < 110 && rgb[1] > 125 && rgb[2] > 170 {
                teal += 1;
            }
            for ny in y.saturating_sub(1)..=(y + 1).min(h - 1) {
                for nx in x.saturating_sub(1)..=(x + 1).min(w - 1) {
                    let n = ny * w + nx;
                    if mask[n] == color {
                        stack.push(n);
                        mask[n] = 0;
                    }
                }
            }
        }
        let (dx, dy) = (right + 1 - left, bottom + 1 - top);
        if !(5..=30).contains(&dx) || !(6..=30).contains(&dy) || total < 20 || luminous < 3 {
            continue;
        }
        let (x, y) = ((left + right) / 2, (top + bottom) / 2);
        // Suppress the action bar, upper-right quest list and mini-map.
        if y > 939 || (x > w * 82 / 100 && y < 365) {
            continue;
        }
        let fill = total * 100 / (dx * dy);
        let aspect = dx * 100 / dy;
        let mass = (sum_y - top * total) * 100 / (total * (dy - 1));
        let id = if color == 1
            && (43..=93).contains(&aspect)
            && fill >= 58
            && luminous * 2 >= total
            && dy >= 9
        {
            "entrance"
        } else if color == 1
            && (58..=101).contains(&aspect)
            && (31..=55).contains(&fill)
            && dy >= 10
            && (top.saturating_sub(5)..=top + dy / 3).any(|row| {
                (left..=right)
                    .filter(|&xx| {
                        let p = &data[3 * (row * w + xx)..][..3];
                        p[0] > 192 && p[1] > 140 && p[2] < 175
                    })
                    .count()
                    >= 2
            })
        {
            "boss"
        } else if color == 2
            && (112..=205).contains(&aspect)
            && (27..=88).contains(&fill)
            && luminous >= 7
            && dx >= 11
        {
            "waypoint"
        } else if color == 2
            && (54..=112).contains(&aspect)
            && (18..=71).contains(&fill)
            && mass >= 51
            && teal >= 3
            && dy >= 9
        {
            "checkpoint"
        } else {
            continue;
        };
        // Tab landmarks have a small grey/white caption immediately above
        // the glyph. Reject scenery and the unlabelled corner map.
        let mut letters = 0;
        let mut columns = 0;
        for xx in x.saturating_sub(40)..=(x + 40).min(w - 1) {
            let mut ink = false;
            for yy in top.saturating_sub(21)..top {
                let p = &data[3 * (yy * w + xx)..][..3];
                let hi = p[0].max(p[1]).max(p[2]);
                let lo = p[0].min(p[1]).min(p[2]);
                if lo > 105 && hi - lo < 39 {
                    letters += 1;
                    ink = true;
                }
            }
            if ink {
                columns += 1;
            }
        }
        if columns >= 12 && letters >= 22 && letters < 620 {
            points.push(Point {
                id,
                x: x as i32,
                y: y as i32,
            });
            // Busy frames are less useful than no frame.
            if points.len() > 14 {
                return Ok(vec![]);
            }
        }
    }
    Ok(points)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_bad_frame() {
        assert!(detect(b"P6\n1920 1080\n255\nshort").is_err());
        assert!(detect(b"P6\n99999999999999 1080\n255\n").is_err());
    }

    #[test]
    fn labelled_icons_only() {
        let mut image = b"P6\n800 1080\n255\n".to_vec();
        let offset = image.len();
        image.resize(offset + 800 * 1080 * 3, 0);
        let mut paint = |x: usize, y: usize, rgb: [u8; 3]| {
            let i = offset + 3 * (800 * y + x);
            image[i..i + 3].copy_from_slice(&rgb);
        };
        for x in [100, 300, 500] {
            for dx in 0..30 {
                for dy in 0..4 {
                    paint(x + dx, 490 + dy, [180; 3]);
                }
            }
        }
        for y in 0..16 {
            for x in 0..10 {
                paint(100 + x, 500 + y, [211, 102, 41]);
                paint(200 + x, 500 + y, [211, 102, 41]); // unlabelled
            }
            for x in 0..14 {
                if y > 9 || (5..9).contains(&x) {
                    paint(300 + x, 500 + y, [60, 160, 218]);
                }
                if (3..13).contains(&y) && !(6..10).contains(&y) || (4..12).contains(&y) && x < 3 {
                    paint(500 + x, 500 + y, [132, 176, 230]);
                }
            }
        }
        let points = detect(&image).unwrap();
        assert_eq!(
            points.iter().map(|p| p.id).collect::<Vec<_>>(),
            ["entrance", "checkpoint", "waypoint"]
        );
    }
}
