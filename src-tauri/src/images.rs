use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};

use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use uuid::Uuid;

const IMAGES_DIR_NAME: &str = "images";
const MAX_IMAGE_DIMENSION: u32 = 1280;
const JPEG_QUALITY: u8 = 82;

pub fn images_dir(app_data_dir: &Path) -> Result<PathBuf, String> {
    let dir = app_data_dir.join(IMAGES_DIR_NAME);
    fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear el directorio de imágenes: {e}"))?;
    Ok(dir)
}

pub fn sanitize_image_filename(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.starts_with('.')
    {
        return Err("Nombre de archivo de imagen no válido.".to_string());
    }
    Ok(trimmed)
}

pub fn strip_base64_prefix(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("data:") {
        if let Some((_, data)) = rest.split_once(',') {
            return data.trim();
        }
    }
    trimmed
}

pub fn save_compressed_image(app_data_dir: &Path, image_base64: &str) -> Result<String, String> {
    let clean_b64 = strip_base64_prefix(image_base64);
    let raw_bytes = BASE64_STANDARD
        .decode(clean_b64)
        .map_err(|e| format!("Imagen base64 inválida: {e}"))?;

    let decoded = image::load_from_memory(&raw_bytes)
        .map_err(|e| format!("No se pudo decodificar la imagen (usa JPG, PNG o WebP): {e}"))?;

    let resized = if decoded.width() > MAX_IMAGE_DIMENSION || decoded.height() > MAX_IMAGE_DIMENSION
    {
        decoded.resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, FilterType::Triangle)
    } else {
        decoded
    };

    let rgb = resized.to_rgb8();
    let mut encoded = Vec::new();
    {
        let mut cursor = Cursor::new(&mut encoded);
        let mut encoder = JpegEncoder::new_with_quality(&mut cursor, JPEG_QUALITY);
        encoder
            .encode(
                rgb.as_raw(),
                rgb.width(),
                rgb.height(),
                image::ExtendedColorType::Rgb8,
            )
            .map_err(|e| format!("Error al comprimir la imagen: {e}"))?;
    }

    let dir = images_dir(app_data_dir)?;
    let filename = format!("{}.jpg", Uuid::now_v7());
    let target = dir.join(&filename);
    fs::write(&target, &encoded)
        .map_err(|e| format!("No se pudo guardar la imagen en disco: {e}"))?;

    Ok(filename)
}

pub fn read_image_data_url(
    app_data_dir: &Path,
    image_path: &str,
) -> Result<Option<String>, String> {
    let filename = sanitize_image_filename(image_path)?;
    let file_path = app_data_dir.join(IMAGES_DIR_NAME).join(filename);
    if !file_path.exists() {
        return Ok(None);
    }

    let bytes =
        fs::read(&file_path).map_err(|e| format!("No se pudo leer la imagen local: {e}"))?;
    let mime = match file_path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("webp") => "image/webp",
        Some("png") => "image/png",
        _ => "image/jpeg",
    };

    let encoded = BASE64_STANDARD.encode(&bytes);
    Ok(Some(format!("data:{mime};base64,{encoded}")))
}
