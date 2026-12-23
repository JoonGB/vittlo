use std::time::Duration;

use serde_json::{json, Value};

use crate::models::{AiImportPayload, AiProvider, RecipeDraft, Step};

const GEMINI_API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_GEMINI_MODEL: &str = "gemini-3.5-flash-lite";
const OPENAI_ENDPOINT: &str = "https://api.openai.com/v1/chat/completions";
const DEFAULT_OPENAI_MODEL: &str = "gpt-4o-mini";

const SYSTEM_PROMPT: &str = r#"Eres un extractor estructurado de recetas de cocina.
Devuelve ÚNICAMENTE un objeto JSON válido (sin markdown, sin explicaciones, sin texto adicional) con esta estructura exacta:
{
  "title": "string (obligatorio, no vacío)",
  "description": "string o null",
  "image_path": null,
  "source_url": "string o null",
  "servings": 2,
  "prep_time_min": 15,
  "cook_time_min": 30,
  "ingredients": [
    { "name": "string", "quantity": 200, "unit": "g", "note": "opcional" }
  ],
  "steps": [
    { "order": 1, "instruction": "string" }
  ],
  "tags": ["string"],
  "notes": "string o null"
}
Reglas estrictas:
- "servings" debe ser un número positivo (usa 1 si no se indica).
- "prep_time_min" y "cook_time_min" deben ser enteros en minutos o null si no se indican.
- En cada ingrediente, "quantity" es número o null, "unit" es string o null, y omite "note" si no aplica.
- En "steps", "order" empieza en 1 y es consecutivo.
- "image_path" siempre debe ser null.
- Respeta el idioma original de la receta."#;

pub async fn import_recipe_with_ai(payload: AiImportPayload) -> Result<RecipeDraft, String> {
    let api_key = payload.api_key.trim();
    if api_key.is_empty() {
        return Err("Configura tu API Key en Ajustes antes de importar con IA.".to_string());
    }

    let text = payload
        .text
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let (image_b64, detected_mime) = match payload
        .image_base64
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(raw) => {
            let (mime_from_prefix, data) = strip_data_url_prefix(raw);
            if data.is_empty() {
                (None, None)
            } else {
                (Some(data), mime_from_prefix)
            }
        }
        None => (None, None),
    };

    if text.is_none() && image_b64.is_none() {
        return Err("Pega el texto de la receta o adjunta una imagen/PDF.".to_string());
    }

    let mime_type = payload
        .mime_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or(detected_mime)
        .unwrap_or("image/jpeg");

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("No se pudo crear el cliente HTTP: {e}"))?;

    let custom_model = payload
        .model
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let raw_json = match payload.provider {
        AiProvider::Gemini => {
            let model = custom_model.unwrap_or(DEFAULT_GEMINI_MODEL);
            call_gemini(&client, api_key, model, text, image_b64, mime_type).await?
        }
        AiProvider::Openai => {
            let model = custom_model.unwrap_or(DEFAULT_OPENAI_MODEL);
            call_openai(&client, api_key, model, text, image_b64, mime_type).await?
        }
    };

    parse_recipe_draft(&raw_json)
}

async fn call_gemini(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    text: Option<&str>,
    image_b64: Option<&str>,
    mime_type: &str,
) -> Result<String, String> {
    let mut parts = vec![json!({ "text": SYSTEM_PROMPT })];

    if let Some(recipe_text) = text {
        parts.push(json!({
            "text": format!("Extrae la receta del siguiente contenido:\n\n{recipe_text}")
        }));
    } else {
        parts.push(json!({
            "text": "Extrae la receta completa del archivo adjunto."
        }));
    }

    if let Some(data) = image_b64 {
        parts.push(json!({
            "inline_data": {
                "mime_type": mime_type,
                "data": data,
            }
        }));
    }

    let body = json!({
        "contents": [{
            "role": "user",
            "parts": parts,
        }],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        }
    });

    let model_id = model.trim().strip_prefix("models/").unwrap_or(model.trim());
    let endpoint = format!("{GEMINI_API_BASE}/{model_id}:generateContent");

    let response = client
        .post(&endpoint)
        .header("x-goog-api-key", api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Error de red al conectar con Gemini: {e}"))?;

    let status = response.status();
    let payload: Value = response
        .json()
        .await
        .map_err(|e| format!("Respuesta inválida de Gemini: {e}"))?;

    if !status.is_success() {
        let message = payload
            .pointer("/error/message")
            .and_then(Value::as_str)
            .unwrap_or("Error desconocido de la API de Gemini");
        return Err(format!("Gemini ({}): {message}", status.as_u16()));
    }

    let text_out = payload
        .pointer("/candidates/0/content/parts")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|p| p.get("text").and_then(Value::as_str))
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();

    if text_out.trim().is_empty() {
        return Err("Gemini no devolvió contenido para la receta.".to_string());
    }

    Ok(text_out)
}

async fn call_openai(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    text: Option<&str>,
    image_b64: Option<&str>,
    mime_type: &str,
) -> Result<String, String> {
    if image_b64.is_some() && !mime_type.starts_with("image/") {
        return Err(
            "OpenAI solo admite imágenes en modo visión. Para archivos PDF usa el proveedor Gemini."
                .to_string(),
        );
    }

    let mut content = Vec::new();
    let user_prompt = match text {
        Some(recipe_text) => format!("Extrae la receta del siguiente contenido:\n\n{recipe_text}"),
        None => "Extrae la receta completa de la imagen adjunta.".to_string(),
    };
    content.push(json!({ "type": "text", "text": user_prompt }));

    if let Some(data) = image_b64 {
        content.push(json!({
            "type": "image_url",
            "image_url": {
                "url": format!("data:{mime_type};base64,{data}")
            }
        }));
    }

    let body = json!({
        "model": model,
        "temperature": 0.1,
        "response_format": { "type": "json_object" },
        "messages": [
            { "role": "system", "content": SYSTEM_PROMPT },
            { "role": "user", "content": content }
        ]
    });

    let response = client
        .post(OPENAI_ENDPOINT)
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Error de red al conectar con OpenAI: {e}"))?;

    let status = response.status();
    let payload: Value = response
        .json()
        .await
        .map_err(|e| format!("Respuesta inválida de OpenAI: {e}"))?;

    if !status.is_success() {
        let message = payload
            .pointer("/error/message")
            .and_then(Value::as_str)
            .unwrap_or("Error desconocido de la API de OpenAI");
        return Err(format!("OpenAI ({}): {message}", status.as_u16()));
    }

    let text_out = payload
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();

    if text_out.trim().is_empty() {
        return Err("OpenAI no devolvió contenido para la receta.".to_string());
    }

    Ok(text_out)
}

fn strip_data_url_prefix(raw: &str) -> (Option<&str>, &str) {
    if let Some(rest) = raw.strip_prefix("data:") {
        if let Some((meta, data)) = rest.split_once(',') {
            let mime = meta.split(';').next().filter(|m| !m.is_empty());
            return (mime, data.trim());
        }
    }
    (None, raw)
}

fn parse_recipe_draft(raw: &str) -> Result<RecipeDraft, String> {
    let cleaned = extract_json_object(raw);
    let mut draft: RecipeDraft = serde_json::from_str(&cleaned)
        .map_err(|e| format!("La IA no devolvió un JSON de receta válido: {e}"))?;

    draft.title = draft.title.trim().to_string();
    if draft.title.is_empty() {
        return Err("La IA no pudo identificar el título de la receta.".to_string());
    }

    draft.image_path = None;
    if !draft.servings.is_finite() || draft.servings <= 0.0 {
        draft.servings = 1.0;
    }

    draft.ingredients.retain(|item| !item.name.trim().is_empty());
    for item in &mut draft.ingredients {
        item.name = item.name.trim().to_string();
        item.unit = item
            .unit
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        item.note = item
            .note
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
    }

    draft.steps = draft
        .steps
        .into_iter()
        .filter_map(|step| {
            let instruction = step.instruction.trim().to_string();
            if instruction.is_empty() {
                None
            } else {
                Some(instruction)
            }
        })
        .enumerate()
        .map(|(idx, instruction)| Step {
            order: (idx + 1) as u32,
            instruction,
        })
        .collect();

    draft.tags = draft
        .tags
        .into_iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();

    Ok(draft)
}

fn extract_json_object(raw: &str) -> String {
    let trimmed = raw.trim();
    let unfenced = if let Some(rest) = trimmed.strip_prefix("```") {
        let after_lang = rest
            .split_once('\n')
            .map(|(_, body)| body)
            .unwrap_or(rest);
        after_lang
            .trim()
            .strip_suffix("```")
            .unwrap_or(after_lang)
            .trim()
    } else {
        trimmed
    };

    if let (Some(start), Some(end)) = (unfenced.find('{'), unfenced.rfind('}')) {
        if start <= end {
            return unfenced[start..=end].to_string();
        }
    }

    unfenced.to_string()
}
