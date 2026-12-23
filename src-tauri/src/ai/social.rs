use std::time::Duration;

use reqwest::Url;
use serde::Deserialize;
use serde_json::json;

use crate::ai::importer::import_recipe_with_ai;
use crate::models::{AiImportPayload, AiProvider, RecipeDraft, SocialImportPayload};

#[derive(Debug, Deserialize)]
struct ExtractorResponse {
    #[serde(default)]
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    transcript: String,
    #[serde(default)]
    source_url: String,
    audio_base64: Option<String>,
    audio_mime_type: Option<String>,
}

fn validate_http_url(raw: &str, label: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(format!("Introduce una URL válida para {label}."));
    }
    let parsed = Url::parse(trimmed)
        .map_err(|_| format!("La URL de {label} no tiene un formato válido."))?;
    match parsed.scheme() {
        "http" | "https" => Ok(parsed),
        _ => Err(format!("La URL de {label} debe usar http:// o https://.")),
    }
}

pub async fn import_recipe_from_social(
    payload: SocialImportPayload,
) -> Result<RecipeDraft, String> {
    let video_url = validate_http_url(&payload.url, "el vídeo")?;
    let base_extractor = validate_http_url(&payload.extractor_url, "el microservicio extractor")?;

    if payload.api_key.trim().is_empty() {
        return Err("Configura tu API Key de IA en Ajustes.".to_string());
    }

    let endpoint = format!("{}/extract", base_extractor.as_str().trim_end_matches('/'));

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| format!("No se pudo crear el cliente HTTP: {e}"))?;

    let mut request = client.post(&endpoint).json(&json!({
        "url": video_url.as_str(),
    }));

    if let Some(token) = payload
        .extractor_token
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
    {
        request = request.bearer_auth(token);
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("No se pudo conectar con el microservicio extractor: {e}"))?;

    let status = response.status();
    if !status.is_success() {
        let body_text = response.text().await.unwrap_or_default();
        return Err(format!(
            "El microservicio respondió con HTTP {}: {}",
            status.as_u16(),
            body_text.trim()
        ));
    }

    let extracted: ExtractorResponse = response
        .json()
        .await
        .map_err(|e| format!("Respuesta inválida del microservicio extractor: {e}"))?;

    let mut text_sections = Vec::new();
    if !extracted.title.trim().is_empty() {
        text_sections.push(format!("Título del vídeo: {}", extracted.title.trim()));
    }
    if !extracted.description.trim().is_empty() {
        text_sections.push(format!(
            "Descripción / caption:\n{}",
            extracted.description.trim()
        ));
    }
    if !extracted.transcript.trim().is_empty() {
        text_sections.push(format!(
            "Transcripción de audio:\n{}",
            extracted.transcript.trim()
        ));
    }

    let combined_text = if text_sections.is_empty() {
        None
    } else {
        Some(text_sections.join("\n\n"))
    };

    let (media_b64, media_mime) = match (payload.provider, extracted.audio_base64) {
        (AiProvider::Gemini, Some(b64)) if !b64.trim().is_empty() => (
            Some(b64),
            extracted.audio_mime_type.or_else(|| Some("audio/mp4".to_string())),
        ),
        _ => (None, None),
    };

    if combined_text.is_none() && media_b64.is_none() {
        return Err(
            "El microservicio no devolvió texto ni transcripción compatible con el proveedor de IA seleccionado (usa Gemini para procesar audio directamente o activa Whisper en el microservicio)."
                .to_string(),
        );
    }

    let mut draft = import_recipe_with_ai(AiImportPayload {
        text: combined_text,
        image_base64: media_b64,
        mime_type: media_mime,
        api_key: payload.api_key,
        provider: payload.provider,
        model: payload.model,
    })
    .await?;

    let canonical_url = if !extracted.source_url.trim().is_empty() {
        extracted.source_url.trim().to_string()
    } else {
        video_url.to_string()
    };
    draft.source_url = Some(canonical_url);

    Ok(draft)
}
