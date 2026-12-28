//! Screenshots (grim), crops, and OCR (tesseract).

use std::io::{Cursor, Write};
use std::process::{Command, Stdio};

use image::{ImageFormat, RgbaImage, imageops::FilterType};
use serde::Deserialize;

/// A rectangle in screenshot (physical) pixels.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
pub struct PxRect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Claude sees images up to about this many pixels on the long side; larger
/// ones are scaled down anyway, so send them already scaled.
pub const MAX_SIDE: u32 = 1568;

/// Captures one output as an uncompressed PNG: fast to write and to load.
pub fn grab(output: &str) -> Result<Vec<u8>, String> {
    let out = Command::new("grim")
        .args(["-t", "png", "-l", "0", "-o", output, "-"])
        .output()
        .map_err(|e| format!("grim: {e}"))?;
    if !out.status.success() || out.stdout.is_empty() {
        return Err(format!("grim: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    Ok(out.stdout)
}

pub fn decode(png: &[u8]) -> Result<RgbaImage, String> {
    image::load_from_memory_with_format(png, ImageFormat::Png)
        .map(|i| i.to_rgba8())
        .map_err(|e| e.to_string())
}

/// The rectangle rounded out to whole pixels and kept inside the image;
/// `None` when nothing of it is left.
pub fn clamp(r: PxRect, width: u32, height: u32) -> Option<(u32, u32, u32, u32)> {
    let x0 = r.x.floor().max(0.0).min(width as f64) as u32;
    let y0 = r.y.floor().max(0.0).min(height as f64) as u32;
    let x1 = (r.x + r.w).ceil().max(0.0).min(width as f64) as u32;
    let y1 = (r.y + r.h).ceil().max(0.0).min(height as f64) as u32;
    (x1 > x0 && y1 > y0).then(|| (x0, y0, x1 - x0, y1 - y0))
}

pub fn crop(img: &RgbaImage, r: Option<PxRect>) -> RgbaImage {
    match r.and_then(|r| clamp(r, img.width(), img.height())) {
        Some((x, y, w, h)) => image::imageops::crop_imm(img, x, y, w, h).to_image(),
        None => img.clone(),
    }
}

/// Scaled down so neither side exceeds `max` (never scaled up).
pub fn fit(img: RgbaImage, max: u32) -> RgbaImage {
    let (w, h) = img.dimensions();
    if w <= max && h <= max {
        return img;
    }
    let k = max as f64 / w.max(h) as f64;
    let (nw, nh) = (((w as f64 * k).round() as u32).max(1), ((h as f64 * k).round() as u32).max(1));
    image::imageops::resize(&img, nw, nh, FilterType::Triangle)
}

pub fn encode_png(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(buf.into_inner())
}

/// Reads the text in an image with tesseract, entirely on this machine.
pub fn ocr(png: &[u8]) -> Result<String, String> {
    let mut child = Command::new("tesseract")
        .args(["-", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("tesseract: {e}"))?;
    child
        .stdin
        .take()
        .ok_or("tesseract: no stdin")?
        .write_all(png)
        .map_err(|e| format!("tesseract: {e}"))?;
    let out = child.wait_with_output().map_err(|e| format!("tesseract: {e}"))?;
    if !out.status.success() {
        return Err(format!("tesseract: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    Ok(tidy_ocr(&String::from_utf8_lossy(&out.stdout)))
}

/// Tesseract ends lines with spaces and paragraphs with form feeds.
pub fn tidy_ocr(text: &str) -> String {
    let text = text.replace('\u{c}', "");
    let lines: Vec<&str> = text.lines().map(str::trim_end).collect();
    lines.join("\n").trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_rounds_out_and_stays_inside() {
        let r = PxRect { x: -10.4, y: 5.6, w: 50.0, h: 2000.0 };
        assert_eq!(clamp(r, 100, 100), Some((0, 5, 40, 95)));
        assert_eq!(clamp(PxRect { x: 200.0, y: 0.0, w: 10.0, h: 10.0 }, 100, 100), None);
    }

    #[test]
    fn crop_and_fit() {
        let img = RgbaImage::new(4000, 2000);
        let c = crop(&img, Some(PxRect { x: 100.0, y: 100.0, w: 3200.0, h: 800.0 }));
        assert_eq!(c.dimensions(), (3200, 800));
        assert_eq!(fit(c, MAX_SIDE).dimensions(), (1568, 392));
        assert_eq!(fit(RgbaImage::new(10, 20), MAX_SIDE).dimensions(), (10, 20));
        assert_eq!(crop(&img, None).dimensions(), (4000, 2000));
    }

    #[test]
    fn png_round_trip() {
        let img = RgbaImage::from_pixel(3, 2, image::Rgba([1, 2, 3, 255]));
        assert_eq!(decode(&encode_png(&img).unwrap()).unwrap(), img);
    }

    #[test]
    fn tidies_ocr_output() {
        assert_eq!(tidy_ocr("hello  \nworld \n\n\u{c}"), "hello\nworld");
    }
}
