use std::collections::HashSet;
use std::time::Duration;

use regex::Regex;
use reqwest::header::{ACCEPT, ACCEPT_LANGUAGE, USER_AGENT};
use reqwest::Url;
use serde_json::Value;

use crate::models::{Ingredient, RecipeDraft, Step};

const BROWSER_USER_AGENT: &str = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

pub async fn scrape_recipe_url(raw_url: &str) -> Result<RecipeDraft, String> {
    let url = normalize_url(raw_url)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::limited(10))
        .build()
        .map_err(|e| format!("No se pudo crear el cliente HTTP: {e}"))?;

    let response = client
        .get(url.as_str())
        .header(USER_AGENT, BROWSER_USER_AGENT)
        .header(
            ACCEPT,
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        )
        .header(ACCEPT_LANGUAGE, "es-ES,es;q=0.9,en;q=0.8")
        .send()
        .await
        .map_err(|e| format!("Error al descargar la URL: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "La página respondió con error HTTP {}",
            response.status().as_u16()
        ));
    }

    let final_url = response.url().to_string();
    let html = response
        .text()
        .await
        .map_err(|e| format!("Error al leer el contenido HTML: {e}"))?;

    extract_recipe_from_html(&html, &final_url)
}

fn normalize_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Introduce una URL válida.".to_string());
    }

    let candidate = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };

    let parsed = Url::parse(&candidate).map_err(|_| "La URL no tiene un formato válido.".to_string())?;
    match parsed.scheme() {
        "http" | "https" => Ok(parsed),
        _ => Err("Solo se admiten URLs http:// o https://.".to_string()),
    }
}

fn extract_recipe_from_html(html: &str, source_url: &str) -> Result<RecipeDraft, String> {
    let script_re = Regex::new(
        r#"(?is)<script\b[^>]*\btype\s*=\s*(?:"application/ld\+json"|'application/ld\+json'|application/ld\+json)[^>]*>(.*?)</script>"#,
    )
    .map_err(|e| e.to_string())?;

    for cap in script_re.captures_iter(html) {
        let Some(raw_block) = cap.get(1).map(|m| m.as_str()) else {
            continue;
        };
        let cleaned = clean_script_json(raw_block);
        if cleaned.is_empty() {
            continue;
        }

        let Ok(value) = serde_json::from_str::<Value>(&cleaned) else {
            continue;
        };

        if let Some(recipe_obj) = find_recipe_node(&value) {
            return map_recipe_node(recipe_obj, source_url);
        }
    }

    Err("No se encontró ninguna receta estructurada (JSON-LD) en esa página.".to_string())
}

fn clean_script_json(raw: &str) -> String {
    let mut s = raw.trim();
    if let Some(stripped) = s.strip_prefix("<!--") {
        s = stripped.trim();
    }
    if let Some(stripped) = s.strip_suffix("-->") {
        s = stripped.trim();
    }
    if let Some(stripped) = s.strip_prefix("//<![CDATA[") {
        s = stripped.trim();
    } else if let Some(stripped) = s.strip_prefix("<![CDATA[") {
        s = stripped.trim();
    }
    if let Some(stripped) = s.strip_suffix("//]]>") {
        s = stripped.trim();
    } else if let Some(stripped) = s.strip_suffix("]]>") {
        s = stripped.trim();
    }
    s.to_string()
}

fn find_recipe_node(value: &Value) -> Option<&serde_json::Map<String, Value>> {
    match value {
        Value::Object(map) => {
            if is_recipe_type(map.get("@type")) {
                return Some(map);
            }
            if let Some(graph) = map.get("@graph") {
                if let Some(found) = find_recipe_node(graph) {
                    return Some(found);
                }
            }
            for child in map.values() {
                if matches!(child, Value::Object(_) | Value::Array(_)) {
                    if let Some(found) = find_recipe_node(child) {
                        return Some(found);
                    }
                }
            }
            None
        }
        Value::Array(items) => {
            for item in items {
                if let Some(found) = find_recipe_node(item) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

fn is_recipe_type(type_val: Option<&Value>) -> bool {
    match type_val {
        Some(Value::String(s)) => is_recipe_type_name(s),
        Some(Value::Array(arr)) => arr
            .iter()
            .any(|v| v.as_str().map(is_recipe_type_name).unwrap_or(false)),
        _ => false,
    }
}

fn is_recipe_type_name(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    lower == "recipe" || lower.ends_with("/recipe") || lower.ends_with(":recipe")
}

fn map_recipe_node(
    map: &serde_json::Map<String, Value>,
    source_url: &str,
) -> Result<RecipeDraft, String> {
    let title = map
        .get("name")
        .and_then(extract_plain_string)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "La receta encontrada no contiene título.".to_string())?;

    let description = map
        .get("description")
        .and_then(extract_plain_string)
        .filter(|s| !s.is_empty());

    let servings = map
        .get("recipeYield")
        .and_then(parse_servings)
        .unwrap_or(1.0);

    let prep_time_min = map.get("prepTime").and_then(parse_duration_minutes);
    let mut cook_time_min = map.get("cookTime").and_then(parse_duration_minutes);
    if prep_time_min.is_none() && cook_time_min.is_none() {
        cook_time_min = map.get("totalTime").and_then(parse_duration_minutes);
    }

    let ingredients = map
        .get("recipeIngredient")
        .or_else(|| map.get("ingredients"))
        .map(extract_ingredients)
        .unwrap_or_default();

    let steps = map
        .get("recipeInstructions")
        .map(extract_steps)
        .unwrap_or_default();

    let tags = extract_tags(map);

    Ok(RecipeDraft {
        title,
        description,
        image_path: None,
        source_url: Some(source_url.to_string()),
        servings,
        prep_time_min,
        cook_time_min,
        ingredients,
        steps,
        tags,
        notes: None,
    })
}

fn extract_plain_string(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => {
            let cleaned = clean_text(s);
            if cleaned.is_empty() {
                None
            } else {
                Some(cleaned)
            }
        }
        Value::Array(arr) => arr.iter().find_map(extract_plain_string),
        Value::Object(map) => map
            .get("@value")
            .or_else(|| map.get("text"))
            .or_else(|| map.get("name"))
            .and_then(extract_plain_string),
        _ => None,
    }
}

fn parse_servings(value: &Value) -> Option<f64> {
    match value {
        Value::Number(n) => n.as_f64().filter(|v| v.is_finite() && *v > 0.0),
        Value::String(s) => extract_first_number(s).filter(|v| *v > 0.0),
        Value::Array(arr) => arr.iter().find_map(parse_servings),
        _ => None,
    }
}

fn extract_first_number(text: &str) -> Option<f64> {
    let re = Regex::new(r"(\d+(?:[.,]\d+)?)").ok()?;
    let m = re.captures(text)?.get(1)?.as_str();
    m.replace(',', ".").parse::<f64>().ok()
}

fn parse_duration_minutes(value: &Value) -> Option<i32> {
    match value {
        Value::Number(n) => n.as_i64().filter(|v| *v >= 0).map(|v| v as i32),
        Value::String(s) => parse_iso8601_duration(s),
        Value::Array(arr) => arr.iter().find_map(parse_duration_minutes),
        _ => None,
    }
}

fn parse_iso8601_duration(raw: &str) -> Option<i32> {
    let trimmed = raw.trim().to_ascii_uppercase();
    if let Ok(plain) = trimmed.parse::<i32>() {
        return (plain >= 0).then_some(plain);
    }

    let re = Regex::new(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$").ok()?;
    let caps = re.captures(&trimmed)?;

    let days: i32 = caps
        .get(1)
        .and_then(|m| m.as_str().parse().ok())
        .unwrap_or(0);
    let hours: i32 = caps
        .get(2)
        .and_then(|m| m.as_str().parse().ok())
        .unwrap_or(0);
    let minutes: i32 = caps
        .get(3)
        .and_then(|m| m.as_str().parse().ok())
        .unwrap_or(0);
    let seconds: i32 = caps
        .get(4)
        .and_then(|m| m.as_str().parse().ok())
        .unwrap_or(0);

    let total = days * 24 * 60 + hours * 60 + minutes + if seconds >= 30 { 1 } else { 0 };
    (total > 0).then_some(total)
}

fn extract_ingredients(value: &Value) -> Vec<Ingredient> {
    let mut lines = Vec::new();
    match value {
        Value::Array(arr) => {
            for item in arr {
                if let Some(text) = extract_plain_string(item) {
                    lines.push(text);
                }
            }
        }
        Value::String(s) => {
            for line in s.lines() {
                let cleaned = clean_text(line);
                if !cleaned.is_empty() {
                    lines.push(cleaned);
                }
            }
        }
        _ => {}
    }

    lines.into_iter().map(|line| parse_ingredient(&line)).collect()
}

fn parse_ingredient(raw: &str) -> Ingredient {
    let normalized = replace_unicode_fractions(raw);
    let trimmed = normalized.trim();

    let (quantity, rest) = parse_leading_quantity(trimmed);
    if quantity.is_none() {
        return Ingredient {
            name: trimmed.to_string(),
            quantity: None,
            unit: None,
            note: None,
        };
    }

    let mut parts = rest.split_whitespace();
    let (unit, name_raw) = if let Some(first_word) = parts.next() {
        let clean_word = first_word.trim_end_matches('.');
        if is_known_unit(clean_word) {
            let remainder = rest[first_word.len()..].trim();
            let stripped = strip_connector(remainder);
            (Some(clean_word.to_string()), stripped.to_string())
        } else {
            (None, strip_connector(rest).to_string())
        }
    } else {
        (None, trimmed.to_string())
    };

    let (name, note) = split_trailing_note(&name_raw);
    let final_name = if name.is_empty() {
        trimmed.to_string()
    } else {
        name
    };

    Ingredient {
        name: final_name,
        quantity,
        unit,
        note,
    }
}

fn replace_unicode_fractions(input: &str) -> String {
    input
        .replace('½', " 1/2 ")
        .replace('¼', " 1/4 ")
        .replace('¾', " 3/4 ")
        .replace('⅓', " 1/3 ")
        .replace('⅔', " 2/3 ")
        .replace('⅛', " 1/8 ")
        .replace('⅜', " 3/8 ")
        .replace('⅝', " 5/8 ")
        .replace('⅞', " 7/8 ")
}

fn parse_leading_quantity(input: &str) -> (Option<f64>, &str) {
    let re = Regex::new(
        r"^\s*(?:(\d+)\s+(\d+)/(\d+)|(\d+)/(\d+)|(\d+(?:[.,]\d+)?))(?:\s*(?:-|–|a|to)\s*\d+(?:[.,]\d+)?)?\s+",
    )
    .ok();

    let Some(re) = re else {
        return (None, input);
    };

    let Some(caps) = re.captures(input) else {
        return (None, input);
    };

    let qty = if let (Some(whole), Some(num), Some(den)) = (caps.get(1), caps.get(2), caps.get(3)) {
        let w: f64 = whole.as_str().parse().unwrap_or(0.0);
        let n: f64 = num.as_str().parse().unwrap_or(0.0);
        let d: f64 = den.as_str().parse().unwrap_or(1.0);
        if d > 0.0 {
            Some(w + n / d)
        } else {
            None
        }
    } else if let (Some(num), Some(den)) = (caps.get(4), caps.get(5)) {
        let n: f64 = num.as_str().parse().unwrap_or(0.0);
        let d: f64 = den.as_str().parse().unwrap_or(1.0);
        if d > 0.0 {
            Some(n / d)
        } else {
            None
        }
    } else if let Some(val) = caps.get(6) {
        val.as_str().replace(',', ".").parse::<f64>().ok()
    } else {
        None
    };

    let matched_len = caps.get(0).map(|m| m.end()).unwrap_or(0);
    (qty.filter(|v| v.is_finite() && *v > 0.0), &input[matched_len..])
}

fn is_known_unit(word: &str) -> bool {
    matches!(
        word.to_ascii_lowercase().as_str(),
        "g" | "gr"
            | "grs"
            | "gramo"
            | "gramos"
            | "kg"
            | "kilo"
            | "kilos"
            | "mg"
            | "ml"
            | "cl"
            | "dl"
            | "l"
            | "lt"
            | "litro"
            | "litros"
            | "cda"
            | "cdas"
            | "cucharada"
            | "cucharadas"
            | "cdta"
            | "cdtas"
            | "cucharadita"
            | "cucharaditas"
            | "taza"
            | "tazas"
            | "vaso"
            | "vasos"
            | "pizca"
            | "pizcas"
            | "diente"
            | "dientes"
            | "unidad"
            | "unidades"
            | "ud"
            | "uds"
            | "lata"
            | "latas"
            | "bote"
            | "botes"
            | "paquete"
            | "paquetes"
            | "sobre"
            | "sobres"
            | "rama"
            | "ramas"
            | "ramita"
            | "ramitas"
            | "hoja"
            | "hojas"
            | "rebanada"
            | "rebanadas"
            | "loncha"
            | "lonchas"
            | "puñado"
            | "puñados"
            | "chorrito"
            | "cup"
            | "cups"
            | "tbsp"
            | "tablespoon"
            | "tablespoons"
            | "tsp"
            | "teaspoon"
            | "teaspoons"
            | "oz"
            | "ounce"
            | "ounces"
            | "lb"
            | "lbs"
            | "pound"
            | "pounds"
            | "clove"
            | "cloves"
            | "slice"
            | "slices"
            | "pinch"
            | "can"
            | "cans"
            | "bunch"
            | "sprig"
            | "sprigs"
            | "piece"
            | "pieces"
            | "stalk"
            | "stalks"
    )
}

fn strip_connector(input: &str) -> &str {
    for prefix in ["de ", "del ", "of "] {
        if let Some(rest) = input.strip_prefix(prefix) {
            return rest.trim_start();
        }
    }
    input
}

fn split_trailing_note(input: &str) -> (String, Option<String>) {
    if let Some(open) = input.rfind('(') {
        if input.ends_with(')') && open > 0 {
            let name = input[..open].trim().trim_end_matches(',').trim();
            let note = input[open + 1..input.len() - 1].trim();
            if !name.is_empty() && !note.is_empty() {
                return (name.to_string(), Some(note.to_string()));
            }
        }
    }
    (input.trim().to_string(), None)
}

fn extract_steps(value: &Value) -> Vec<Step> {
    let mut raw_steps = Vec::new();
    collect_step_texts(value, &mut raw_steps);

    raw_steps
        .into_iter()
        .enumerate()
        .map(|(idx, instruction)| Step {
            order: (idx + 1) as u32,
            instruction,
        })
        .collect()
}

fn collect_step_texts(value: &Value, out: &mut Vec<String>) {
    match value {
        Value::String(s) => {
            for line in s.lines() {
                let cleaned = clean_text(line);
                if !cleaned.is_empty() {
                    out.push(cleaned);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                collect_step_texts(item, out);
            }
        }
        Value::Object(map) => {
            if let Some(elements) = map.get("itemListElement") {
                collect_step_texts(elements, out);
                return;
            }
            if let Some(text) = map
                .get("text")
                .or_else(|| map.get("description"))
                .or_else(|| map.get("name"))
                .and_then(extract_plain_string)
            {
                if !text.is_empty() {
                    out.push(text);
                }
            }
        }
        _ => {}
    }
}

fn extract_tags(map: &serde_json::Map<String, Value>) -> Vec<String> {
    let mut result = Vec::new();
    let mut seen = HashSet::new();

    for key in ["recipeCategory", "recipeCuisine", "keywords"] {
        let Some(val) = map.get(key) else {
            continue;
        };
        collect_tag_strings(val, &mut result, &mut seen);
    }

    result
}

fn collect_tag_strings(value: &Value, out: &mut Vec<String>, seen: &mut HashSet<String>) {
    match value {
        Value::String(s) => {
            for part in s.split(',') {
                let cleaned = clean_text(part);
                if !cleaned.is_empty() && seen.insert(cleaned.to_lowercase()) {
                    out.push(cleaned);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                collect_tag_strings(item, out, seen);
            }
        }
        _ => {}
    }
}

fn clean_text(raw: &str) -> String {
    let without_tags = Regex::new(r"<[^>]+>")
        .map(|re| re.replace_all(raw, " ").into_owned())
        .unwrap_or_else(|_| raw.to_string());

    let decoded = decode_html_entities(&without_tags);

    decoded
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn decode_html_entities(input: &str) -> String {
    let named = input
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&deg;", "°")
        .replace("&ordm;", "º")
        .replace("&frac12;", "½")
        .replace("&frac14;", "¼")
        .replace("&frac34;", "¾");

    let Ok(num_re) = Regex::new(r"&#(x[0-9a-fA-F]+|\d+);") else {
        return named;
    };

    num_re
        .replace_all(&named, |caps: &regex::Captures<'_>| {
            let token = &caps[1];
            let code = if let Some(hex) = token.strip_prefix('x').or_else(|| token.strip_prefix('X'))
            {
                u32::from_str_radix(hex, 16).ok()
            } else {
                token.parse::<u32>().ok()
            };
            code.and_then(char::from_u32)
                .map(|c| c.to_string())
                .unwrap_or_else(|| caps[0].to_string())
        })
        .into_owned()
}
