use std::fs::File;
use std::io::{BufReader, BufWriter, Write};
use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits, Rgb, RgbImage};

const MAX_PIXELS: u64 = 32_000_000;
const MAX_INPUT_BYTES: u64 = 128 * 1024 * 1024;

fn decode(source: &Path) -> Result<DynamicImage, String> {
    let file = File::open(source).map_err(|_| "Cannot open the image.")?;
    if file.metadata().map_err(|_| "Cannot read the image size.")?.len() > MAX_INPUT_BYTES {
        return Err("Choose an image smaller than 128 MB.".into());
    }
    let mut reader =
        ImageReader::new(BufReader::new(file)).with_guessed_format().map_err(|_| "Cannot identify the image.")?;
    if !matches!(reader.format(), Some(ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::Bmp)) {
        return Err("Choose a PNG, JPEG or BMP image.".into());
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(16_384);
    limits.max_image_height = Some(16_384);
    limits.max_alloc = Some(256 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|_| "The image is unreadable or too large.")?;
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > MAX_PIXELS {
        return Err("Choose an image up to 32 megapixels.".into());
    }
    let orientation = decoder.orientation().map_err(|_| "Cannot read the image orientation.")?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(|_| "Cannot decode the image.")?;
    // A JPEG from a phone can rely on EXIF rotation, which the new file will not carry.
    image.apply_orientation(orientation);
    Ok(image)
}

fn on_white(image: DynamicImage) -> RgbImage {
    if !image.color().has_alpha() {
        return image.into_rgb8();
    }
    let rgba = image.into_rgba8();
    RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let [r, g, b, a] = rgba.get_pixel(x, y).0;
        let alpha = u16::from(a);
        Rgb([r, g, b].map(|value| ((u16::from(value) * alpha + 255 * (255 - alpha) + 127) / 255) as u8))
    })
}

pub(super) fn write(source: &Path, file: &mut File, jpeg: bool) -> Result<(), String> {
    let image = decode(source)?;
    let mut writer = BufWriter::new(file);
    let result = if jpeg {
        JpegEncoder::new_with_quality(&mut writer, 92).encode_image(&on_white(image))
    } else {
        image.write_to(&mut writer, ImageFormat::Png)
    };
    result.map_err(|_| "Could not encode the image.")?;
    writer.flush().map_err(|_| "Could not save the image.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    #[test]
    fn jpeg_uses_a_white_background_and_preserves_opaque_pixels() {
        let mut pixels = RgbaImage::new(3, 1);
        pixels.put_pixel(1, 0, Rgba([0, 0, 0, 128]));
        pixels.put_pixel(2, 0, Rgba([3, 4, 5, 255]));
        let result = on_white(DynamicImage::ImageRgba8(pixels));
        assert_eq!(result.get_pixel(0, 0).0, [255; 3]);
        assert_eq!(result.get_pixel(1, 0).0, [127; 3]);
        assert_eq!(result.get_pixel(2, 0).0, [3, 4, 5]);
    }
}
