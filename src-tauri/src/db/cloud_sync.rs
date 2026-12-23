use std::collections::{HashMap, HashSet};
use std::time::Duration;

use chrono::{DateTime, SecondsFormat, Utc};
use reqwest::Url;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

use crate::db::Database;
use crate::models::{CloudSyncConfig, CloudSyncStats};

const REMOTE_SCHEMA_STATEMENTS: &[&str] = &[
    r#"CREATE TABLE IF NOT EXISTS recipes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        image_path TEXT,
        source_url TEXT,
        servings REAL DEFAULT 1,
        prep_time_min INTEGER,
        cook_time_min INTEGER,
        ingredients_json TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
    )"#,
    r#"CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        kind TEXT NOT NULL DEFAULT 'tag',
        updated_at TEXT NOT NULL,
        deleted_at TEXT
    )"#,
    r#"CREATE TABLE IF NOT EXISTS recipe_tags (
        recipe_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        PRIMARY KEY (recipe_id, tag_id),
        FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    )"#,
    r#"CREATE TABLE IF NOT EXISTS shopping_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        quantity REAL,
        unit TEXT,
        tag TEXT NOT NULL DEFAULT 'General',
        checked INTEGER NOT NULL DEFAULT 0,
        recipe_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL
    )"#,
    r#"CREATE TABLE IF NOT EXISTS meal_plans (
        id TEXT PRIMARY KEY,
        plan_date TEXT NOT NULL,
        meal_slot TEXT NOT NULL,
        recipe_id TEXT NOT NULL,
        servings REAL DEFAULT 1,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE
    )"#,
];

#[derive(Debug, Clone)]
struct TagRow {
    id: String,
    name: String,
    kind: String,
    updated_at: String,
    deleted_at: Option<String>,
}

#[derive(Debug, Clone)]
struct RecipeRow {
    id: String,
    title: String,
    description: Option<String>,
    image_path: Option<String>,
    source_url: Option<String>,
    servings: f64,
    prep_time_min: Option<i32>,
    cook_time_min: Option<i32>,
    ingredients_json: String,
    steps_json: String,
    notes: Option<String>,
    created_at: String,
    updated_at: String,
    deleted_at: Option<String>,
    tag_names: Vec<String>,
}

#[derive(Debug, Clone)]
struct ShoppingRow {
    id: String,
    name: String,
    quantity: Option<f64>,
    unit: Option<String>,
    tag: String,
    checked: i32,
    recipe_id: Option<String>,
    created_at: String,
    updated_at: String,
    deleted_at: Option<String>,
}

#[derive(Debug, Clone)]
struct MealPlanRow {
    id: String,
    plan_date: String,
    meal_slot: String,
    recipe_id: String,
    servings: f64,
    notes: Option<String>,
    created_at: String,
    updated_at: String,
    deleted_at: Option<String>,
}

struct Snapshot {
    tags: HashMap<String, TagRow>,
    recipes: HashMap<String, RecipeRow>,
    shopping: HashMap<String, ShoppingRow>,
    planner: HashMap<String, MealPlanRow>,
}

struct HranaStmt {
    sql: String,
    args: Vec<Value>,
}

fn hrana_text(value: &str) -> Value {
    json!({ "type": "text", "value": value })
}

fn hrana_opt_text(value: Option<&str>) -> Value {
    match value {
        Some(v) => hrana_text(v),
        None => json!({ "type": "null" }),
    }
}

fn hrana_int(value: i64) -> Value {
    json!({ "type": "integer", "value": value.to_string() })
}

fn hrana_opt_int(value: Option<i32>) -> Value {
    match value {
        Some(v) => hrana_int(i64::from(v)),
        None => json!({ "type": "null" }),
    }
}

fn hrana_float(value: f64) -> Value {
    json!({ "type": "float", "value": value })
}

fn hrana_opt_float(value: Option<f64>) -> Value {
    match value {
        Some(v) => hrana_float(v),
        None => json!({ "type": "null" }),
    }
}

fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn is_newer_timestamp(candidate: &str, baseline: &str) -> bool {
    match (
        DateTime::parse_from_rfc3339(candidate),
        DateTime::parse_from_rfc3339(baseline),
    ) {
        (Ok(c), Ok(b)) => c > b,
        _ => candidate > baseline,
    }
}

fn normalize_turso_pipeline_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Introduce la URL de tu base de datos Turso/libSQL.".to_string());
    }

    let http_url = if let Some(rest) = trimmed.strip_prefix("libsql://") {
        format!("https://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("ws://") {
        format!("http://{rest}")
    } else {
        trimmed.to_string()
    };

    let parsed = Url::parse(&http_url)
        .map_err(|_| "La URL de Turso/libSQL no tiene un formato válido.".to_string())?;

    match parsed.scheme() {
        "http" | "https" => {
            let base = parsed.as_str().trim_end_matches('/');
            if base.ends_with("/v2/pipeline") {
                Ok(base.to_string())
            } else {
                Ok(format!("{base}/v2/pipeline"))
            }
        }
        _ => Err("La URL de Turso debe empezar por libsql://, https:// o http://.".to_string()),
    }
}

async fn execute_pipeline(
    client: &reqwest::Client,
    pipeline_url: &str,
    auth_token: &str,
    statements: &[HranaStmt],
) -> Result<Vec<Vec<Vec<Value>>>, String> {
    if statements.is_empty() {
        return Ok(Vec::new());
    }

    let mut requests = Vec::with_capacity(statements.len() + 1);
    for stmt in statements {
        requests.push(json!({
            "type": "execute",
            "stmt": {
                "sql": stmt.sql,
                "args": stmt.args,
            }
        }));
    }
    requests.push(json!({ "type": "close" }));

    let mut req = client.post(pipeline_url).json(&json!({ "requests": requests }));
    if !auth_token.trim().is_empty() {
        req = req.bearer_auth(auth_token.trim());
    }

    let response = req
        .send()
        .await
        .map_err(|e| format!("Error de red al conectar con Turso: {e}"))?;

    let status = response.status();
    let payload: Value = response
        .json()
        .await
        .map_err(|e| format!("Respuesta inválida de Turso: {e}"))?;

    if !status.is_success() {
        let message = payload
            .get("message")
            .or_else(|| payload.get("error"))
            .and_then(Value::as_str)
            .unwrap_or("Error de autenticación o consulta en Turso");
        return Err(format!("Turso ({}): {message}", status.as_u16()));
    }

    let results = payload
        .get("results")
        .and_then(Value::as_array)
        .ok_or_else(|| "Respuesta de pipeline Turso sin campo 'results'.".to_string())?;

    let mut parsed_rows = Vec::with_capacity(statements.len());
    for item in results.iter().take(statements.len()) {
        let result_type = item.get("type").and_then(Value::as_str).unwrap_or("");
        if result_type == "error" {
            let msg = item
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("Error SQL remoto en Turso");
            return Err(format!("Turso SQL: {msg}"));
        }

        let rows = item
            .pointer("/response/result/rows")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .map(|row| row.as_array().cloned().unwrap_or_default())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        parsed_rows.push(rows);
    }

    Ok(parsed_rows)
}

fn cell_as_opt_string(cell: Option<&Value>) -> Option<String> {
    let val = cell?;
    match val.get("type").and_then(Value::as_str) {
        Some("null") | None => None,
        Some("text") => val.get("value").and_then(Value::as_str).map(str::to_string),
        Some("integer") => val
            .get("value")
            .and_then(|v| v.as_str().map(str::to_string).or_else(|| v.as_i64().map(|n| n.to_string()))),
        Some("float") => val.get("value").and_then(Value::as_f64).map(|f| f.to_string()),
        _ => None,
    }
}

fn cell_as_string(cell: Option<&Value>) -> String {
    cell_as_opt_string(cell).unwrap_or_default()
}

fn cell_as_opt_i32(cell: Option<&Value>) -> Option<i32> {
    let val = cell?;
    match val.get("type").and_then(Value::as_str) {
        Some("null") | None => None,
        Some("integer") => val.get("value").and_then(|v| {
            v.as_i64()
                .map(|n| n as i32)
                .or_else(|| v.as_str().and_then(|s| s.parse::<i32>().ok()))
        }),
        Some("float") => val.get("value").and_then(Value::as_f64).map(|f| f as i32),
        Some("text") => val.get("value").and_then(Value::as_str).and_then(|s| s.parse().ok()),
        _ => None,
    }
}

fn cell_as_opt_f64(cell: Option<&Value>) -> Option<f64> {
    let val = cell?;
    match val.get("type").and_then(Value::as_str) {
        Some("null") | None => None,
        Some("float") => val.get("value").and_then(Value::as_f64),
        Some("integer") => val.get("value").and_then(|v| {
            v.as_i64()
                .map(|n| n as f64)
                .or_else(|| v.as_str().and_then(|s| s.parse::<f64>().ok()))
        }),
        Some("text") => val.get("value").and_then(Value::as_str).and_then(|s| s.parse().ok()),
        _ => None,
    }
}

fn load_local_snapshot(conn: &Connection) -> Result<Snapshot, String> {
    let mut tags = HashMap::new();
    let mut tag_id_to_name = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, name, kind, updated_at, deleted_at FROM tags")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(TagRow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    kind: row.get(2)?,
                    updated_at: row.get(3)?,
                    deleted_at: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            let tag = r.map_err(|e| e.to_string())?;
            tag_id_to_name.insert(tag.id.clone(), tag.name.clone());
            tags.insert(tag.id.clone(), tag);
        }
    }

    let mut recipe_tag_map: HashMap<String, Vec<String>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT recipe_id, tag_id FROM recipe_tags")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for r in rows {
            let (recipe_id, tag_id) = r.map_err(|e| e.to_string())?;
            if let Some(tag_name) = tag_id_to_name.get(&tag_id) {
                recipe_tag_map
                    .entry(recipe_id)
                    .or_default()
                    .push(tag_name.clone());
            }
        }
    }

    let mut recipes = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, title, description, image_path, source_url, servings,
                        prep_time_min, cook_time_min, ingredients_json, steps_json,
                        notes, created_at, updated_at, deleted_at
                 FROM recipes",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                let id: String = row.get(0)?;
                Ok(RecipeRow {
                    tag_names: recipe_tag_map.remove(&id).unwrap_or_default(),
                    id,
                    title: row.get(1)?,
                    description: row.get(2)?,
                    image_path: row.get(3)?,
                    source_url: row.get(4)?,
                    servings: row.get(5)?,
                    prep_time_min: row.get(6)?,
                    cook_time_min: row.get(7)?,
                    ingredients_json: row.get(8)?,
                    steps_json: row.get(9)?,
                    notes: row.get(10)?,
                    created_at: row.get(11)?,
                    updated_at: row.get(12)?,
                    deleted_at: row.get(13)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            let rec = r.map_err(|e| e.to_string())?;
            recipes.insert(rec.id.clone(), rec);
        }
    }

    let mut shopping = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, name, quantity, unit, tag, checked, recipe_id,
                        created_at, updated_at, deleted_at
                 FROM shopping_items",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ShoppingRow {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    quantity: row.get(2)?,
                    unit: row.get(3)?,
                    tag: row.get(4)?,
                    checked: row.get(5)?,
                    recipe_id: row.get(6)?,
                    created_at: row.get(7)?,
                    updated_at: row.get(8)?,
                    deleted_at: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            let item = r.map_err(|e| e.to_string())?;
            shopping.insert(item.id.clone(), item);
        }
    }

    let mut planner = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, plan_date, meal_slot, recipe_id, servings, notes,
                        created_at, updated_at, deleted_at
                 FROM meal_plans",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(MealPlanRow {
                    id: row.get(0)?,
                    plan_date: row.get(1)?,
                    meal_slot: row.get(2)?,
                    recipe_id: row.get(3)?,
                    servings: row.get(4)?,
                    notes: row.get(5)?,
                    created_at: row.get(6)?,
                    updated_at: row.get(7)?,
                    deleted_at: row.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            let entry = r.map_err(|e| e.to_string())?;
            planner.insert(entry.id.clone(), entry);
        }
    }

    Ok(Snapshot {
        tags,
        recipes,
        shopping,
        planner,
    })
}

async fn load_remote_snapshot(
    client: &reqwest::Client,
    pipeline_url: &str,
    auth_token: &str,
) -> Result<Snapshot, String> {
    let queries = vec![
        HranaStmt {
            sql: "SELECT id, name, kind, updated_at, deleted_at FROM tags".to_string(),
            args: vec![],
        },
        HranaStmt {
            sql: "SELECT recipe_id, tag_id FROM recipe_tags".to_string(),
            args: vec![],
        },
        HranaStmt {
            sql: "SELECT id, title, description, image_path, source_url, servings, prep_time_min, cook_time_min, ingredients_json, steps_json, notes, created_at, updated_at, deleted_at FROM recipes".to_string(),
            args: vec![],
        },
        HranaStmt {
            sql: "SELECT id, name, quantity, unit, tag, checked, recipe_id, created_at, updated_at, deleted_at FROM shopping_items".to_string(),
            args: vec![],
        },
        HranaStmt {
            sql: "SELECT id, plan_date, meal_slot, recipe_id, servings, notes, created_at, updated_at, deleted_at FROM meal_plans".to_string(),
            args: vec![],
        },
    ];

    let results = execute_pipeline(client, pipeline_url, auth_token, &queries).await?;
    if results.len() < 5 {
        return Err("Respuesta incompleta al descargar tablas de Turso.".to_string());
    }

    let mut tags = HashMap::new();
    let mut tag_id_to_name = HashMap::new();
    for row in &results[0] {
        let id = cell_as_string(row.first());
        let name = cell_as_string(row.get(1));
        if id.is_empty() || name.is_empty() {
            continue;
        }
        tag_id_to_name.insert(id.clone(), name.clone());
        tags.insert(
            id.clone(),
            TagRow {
                id,
                name,
                kind: cell_as_opt_string(row.get(2)).unwrap_or_else(|| "tag".to_string()),
                updated_at: cell_as_string(row.get(3)),
                deleted_at: cell_as_opt_string(row.get(4)),
            },
        );
    }

    let mut recipe_tag_map: HashMap<String, Vec<String>> = HashMap::new();
    for row in &results[1] {
        let recipe_id = cell_as_string(row.first());
        let tag_id = cell_as_string(row.get(1));
        if let Some(tag_name) = tag_id_to_name.get(&tag_id) {
            recipe_tag_map
                .entry(recipe_id)
                .or_default()
                .push(tag_name.clone());
        }
    }

    let mut recipes = HashMap::new();
    for row in &results[2] {
        let id = cell_as_string(row.first());
        if id.is_empty() {
            continue;
        }
        recipes.insert(
            id.clone(),
            RecipeRow {
                tag_names: recipe_tag_map.remove(&id).unwrap_or_default(),
                id,
                title: cell_as_string(row.get(1)),
                description: cell_as_opt_string(row.get(2)),
                image_path: cell_as_opt_string(row.get(3)),
                source_url: cell_as_opt_string(row.get(4)),
                servings: cell_as_opt_f64(row.get(5)).unwrap_or(1.0),
                prep_time_min: cell_as_opt_i32(row.get(6)),
                cook_time_min: cell_as_opt_i32(row.get(7)),
                ingredients_json: cell_as_opt_string(row.get(8))
                    .unwrap_or_else(|| "[]".to_string()),
                steps_json: cell_as_opt_string(row.get(9)).unwrap_or_else(|| "[]".to_string()),
                notes: cell_as_opt_string(row.get(10)),
                created_at: cell_as_string(row.get(11)),
                updated_at: cell_as_string(row.get(12)),
                deleted_at: cell_as_opt_string(row.get(13)),
            },
        );
    }

    let mut shopping = HashMap::new();
    for row in &results[3] {
        let id = cell_as_string(row.first());
        if id.is_empty() {
            continue;
        }
        shopping.insert(
            id.clone(),
            ShoppingRow {
                id,
                name: cell_as_string(row.get(1)),
                quantity: cell_as_opt_f64(row.get(2)),
                unit: cell_as_opt_string(row.get(3)),
                tag: cell_as_opt_string(row.get(4)).unwrap_or_else(|| "General".to_string()),
                checked: cell_as_opt_i32(row.get(5)).unwrap_or(0),
                recipe_id: cell_as_opt_string(row.get(6)),
                created_at: cell_as_string(row.get(7)),
                updated_at: cell_as_string(row.get(8)),
                deleted_at: cell_as_opt_string(row.get(9)),
            },
        );
    }

    let mut planner = HashMap::new();
    for row in &results[4] {
        let id = cell_as_string(row.first());
        if id.is_empty() {
            continue;
        }
        planner.insert(
            id.clone(),
            MealPlanRow {
                id,
                plan_date: cell_as_string(row.get(1)),
                meal_slot: cell_as_opt_string(row.get(2)).unwrap_or_else(|| "lunch".to_string()),
                recipe_id: cell_as_string(row.get(3)),
                servings: cell_as_opt_f64(row.get(4)).unwrap_or(1.0),
                notes: cell_as_opt_string(row.get(5)),
                created_at: cell_as_string(row.get(6)),
                updated_at: cell_as_string(row.get(7)),
                deleted_at: cell_as_opt_string(row.get(8)),
            },
        );
    }

    Ok(Snapshot {
        tags,
        recipes,
        shopping,
        planner,
    })
}

fn apply_local_pulls(
    conn: &mut Connection,
    tags_to_pull: &[TagRow],
    recipes_to_pull: &[RecipeRow],
    shopping_to_pull: &[ShoppingRow],
    planner_to_pull: &[MealPlanRow],
) -> Result<(), String> {
    if tags_to_pull.is_empty()
        && recipes_to_pull.is_empty()
        && shopping_to_pull.is_empty()
        && planner_to_pull.is_empty()
    {
        return Ok(());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;

    for tag in tags_to_pull {
        let by_id: Option<String> = tx
            .query_row("SELECT id FROM tags WHERE id = ?1", params![tag.id], |r| {
                r.get(0)
            })
            .optional()
            .map_err(|e| e.to_string())?;

        if by_id.is_some() {
            let name_taken: Option<String> = tx
                .query_row(
                    "SELECT id FROM tags WHERE name = ?1 AND id != ?2",
                    params![tag.name, tag.id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            if name_taken.is_none() {
                tx.execute(
                    "UPDATE tags SET name = ?1, kind = ?2, updated_at = ?3, deleted_at = ?4 WHERE id = ?5",
                    params![tag.name, tag.kind, tag.updated_at, tag.deleted_at, tag.id],
                )
                .map_err(|e| e.to_string())?;
            } else {
                tx.execute(
                    "UPDATE tags SET kind = ?1, updated_at = ?2, deleted_at = ?3 WHERE id = ?4",
                    params![tag.kind, tag.updated_at, tag.deleted_at, tag.id],
                )
                .map_err(|e| e.to_string())?;
            }
        } else {
            let by_name: Option<String> = tx
                .query_row(
                    "SELECT id FROM tags WHERE name = ?1",
                    params![tag.name],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            if let Some(existing_id) = by_name {
                tx.execute(
                    "UPDATE tags SET kind = ?1, updated_at = ?2, deleted_at = ?3 WHERE id = ?4",
                    params![tag.kind, tag.updated_at, tag.deleted_at, existing_id],
                )
                .map_err(|e| e.to_string())?;
            } else {
                tx.execute(
                    "INSERT INTO tags (id, name, kind, updated_at, deleted_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![tag.id, tag.name, tag.kind, tag.updated_at, tag.deleted_at],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    for rec in recipes_to_pull {
        tx.execute(
            "INSERT INTO recipes (
                id, title, description, image_path, source_url, servings,
                prep_time_min, cook_time_min, ingredients_json, steps_json,
                notes, created_at, updated_at, deleted_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
             ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                description = excluded.description,
                image_path = excluded.image_path,
                source_url = excluded.source_url,
                servings = excluded.servings,
                prep_time_min = excluded.prep_time_min,
                cook_time_min = excluded.cook_time_min,
                ingredients_json = excluded.ingredients_json,
                steps_json = excluded.steps_json,
                notes = excluded.notes,
                created_at = excluded.created_at,
                updated_at = excluded.updated_at,
                deleted_at = excluded.deleted_at",
            params![
                rec.id,
                rec.title,
                rec.description,
                rec.image_path,
                rec.source_url,
                rec.servings,
                rec.prep_time_min,
                rec.cook_time_min,
                rec.ingredients_json,
                rec.steps_json,
                rec.notes,
                rec.created_at,
                rec.updated_at,
                rec.deleted_at,
            ],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "DELETE FROM recipe_tags WHERE recipe_id = ?1",
            params![rec.id],
        )
        .map_err(|e| e.to_string())?;

        let mut seen = HashSet::new();
        for tag_name in &rec.tag_names {
            let trimmed = tag_name.trim();
            if trimmed.is_empty() || !seen.insert(trimmed.to_lowercase()) {
                continue;
            }
            let tag_id: Option<String> = tx
                .query_row(
                    "SELECT id FROM tags WHERE name = ?1",
                    params![trimmed],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if let Some(tid) = tag_id {
                tx.execute(
                    "INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?1, ?2)",
                    params![rec.id, tid],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    for item in shopping_to_pull {
        let valid_recipe_id = match item.recipe_id.as_deref() {
            Some(rid) => tx
                .query_row("SELECT id FROM recipes WHERE id = ?1", params![rid], |r| {
                    r.get::<_, String>(0)
                })
                .optional()
                .map_err(|e| e.to_string())?,
            None => None,
        };

        tx.execute(
            "INSERT INTO shopping_items (
                id, name, quantity, unit, tag, checked, recipe_id,
                created_at, updated_at, deleted_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                quantity = excluded.quantity,
                unit = excluded.unit,
                tag = excluded.tag,
                checked = excluded.checked,
                recipe_id = excluded.recipe_id,
                created_at = excluded.created_at,
                updated_at = excluded.updated_at,
                deleted_at = excluded.deleted_at",
            params![
                item.id,
                item.name,
                item.quantity,
                item.unit,
                item.tag,
                item.checked,
                valid_recipe_id,
                item.created_at,
                item.updated_at,
                item.deleted_at,
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    for entry in planner_to_pull {
        let recipe_exists: Option<String> = tx
            .query_row(
                "SELECT id FROM recipes WHERE id = ?1",
                params![entry.recipe_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if recipe_exists.is_none() {
            continue;
        }

        tx.execute(
            "INSERT INTO meal_plans (
                id, plan_date, meal_slot, recipe_id, servings, notes,
                created_at, updated_at, deleted_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET
                plan_date = excluded.plan_date,
                meal_slot = excluded.meal_slot,
                recipe_id = excluded.recipe_id,
                servings = excluded.servings,
                notes = excluded.notes,
                created_at = excluded.created_at,
                updated_at = excluded.updated_at,
                deleted_at = excluded.deleted_at",
            params![
                entry.id,
                entry.plan_date,
                entry.meal_slot,
                entry.recipe_id,
                entry.servings,
                entry.notes,
                entry.created_at,
                entry.updated_at,
                entry.deleted_at,
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub async fn test_connection(config: CloudSyncConfig) -> Result<String, String> {
    let pipeline_url = normalize_turso_pipeline_url(&config.turso_url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("No se pudo crear el cliente HTTP: {e}"))?;

    execute_pipeline(
        &client,
        &pipeline_url,
        &config.auth_token,
        &[HranaStmt {
            sql: "SELECT 1".to_string(),
            args: vec![],
        }],
    )
    .await?;

    Ok("Conexión con Turso verificada correctamente.".to_string())
}

pub async fn sync_with_turso(
    db: &Database,
    config: CloudSyncConfig,
) -> Result<CloudSyncStats, String> {
    let pipeline_url = normalize_turso_pipeline_url(&config.turso_url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("No se pudo crear el cliente HTTP: {e}"))?;

    let schema_stmts: Vec<HranaStmt> = REMOTE_SCHEMA_STATEMENTS
        .iter()
        .map(|sql| HranaStmt {
            sql: (*sql).to_string(),
            args: vec![],
        })
        .collect();
    execute_pipeline(&client, &pipeline_url, &config.auth_token, &schema_stmts).await?;

    let remote = load_remote_snapshot(&client, &pipeline_url, &config.auth_token).await?;
    let local = {
        let conn = db.conn()?;
        load_local_snapshot(&conn)?
    };

    let mut stats = CloudSyncStats::default();

    let mut tags_to_pull = Vec::new();
    let mut tags_to_push = Vec::new();
    let mut remote_tag_name_to_id: HashMap<String, String> = remote
        .tags
        .values()
        .map(|t| (t.name.to_lowercase(), t.id.clone()))
        .collect();

    for (id, r_tag) in &remote.tags {
        match local.tags.get(id) {
            None => {
                tags_to_pull.push(r_tag.clone());
            }
            Some(l_tag) => {
                if is_newer_timestamp(&r_tag.updated_at, &l_tag.updated_at) {
                    tags_to_pull.push(r_tag.clone());
                } else if is_newer_timestamp(&l_tag.updated_at, &r_tag.updated_at) {
                    tags_to_push.push(l_tag.clone());
                }
            }
        }
    }
    for (id, l_tag) in &local.tags {
        if !remote.tags.contains_key(id) {
            tags_to_push.push(l_tag.clone());
        }
    }

    let mut recipes_to_pull = Vec::new();
    let mut recipes_to_push = Vec::new();
    for (id, r_rec) in &remote.recipes {
        match local.recipes.get(id) {
            None => recipes_to_pull.push(r_rec.clone()),
            Some(l_rec) => {
                if is_newer_timestamp(&r_rec.updated_at, &l_rec.updated_at) {
                    recipes_to_pull.push(r_rec.clone());
                } else if is_newer_timestamp(&l_rec.updated_at, &r_rec.updated_at) {
                    recipes_to_push.push(l_rec.clone());
                }
            }
        }
    }
    for (id, l_rec) in &local.recipes {
        if !remote.recipes.contains_key(id) {
            recipes_to_push.push(l_rec.clone());
        }
    }

    let mut shopping_to_pull = Vec::new();
    let mut shopping_to_push = Vec::new();
    for (id, r_item) in &remote.shopping {
        match local.shopping.get(id) {
            None => shopping_to_pull.push(r_item.clone()),
            Some(l_item) => {
                if is_newer_timestamp(&r_item.updated_at, &l_item.updated_at) {
                    shopping_to_pull.push(r_item.clone());
                } else if is_newer_timestamp(&l_item.updated_at, &r_item.updated_at) {
                    shopping_to_push.push(l_item.clone());
                }
            }
        }
    }
    for (id, l_item) in &local.shopping {
        if !remote.shopping.contains_key(id) {
            shopping_to_push.push(l_item.clone());
        }
    }

    let mut planner_to_pull = Vec::new();
    let mut planner_to_push = Vec::new();
    for (id, r_entry) in &remote.planner {
        match local.planner.get(id) {
            None => planner_to_pull.push(r_entry.clone()),
            Some(l_entry) => {
                if is_newer_timestamp(&r_entry.updated_at, &l_entry.updated_at) {
                    planner_to_pull.push(r_entry.clone());
                } else if is_newer_timestamp(&l_entry.updated_at, &r_entry.updated_at) {
                    planner_to_push.push(l_entry.clone());
                }
            }
        }
    }
    for (id, l_entry) in &local.planner {
        if !remote.planner.contains_key(id) {
            planner_to_push.push(l_entry.clone());
        }
    }

    {
        let mut conn = db.conn()?;
        apply_local_pulls(
            &mut conn,
            &tags_to_pull,
            &recipes_to_pull,
            &shopping_to_pull,
            &planner_to_pull,
        )?;
    }

    let mut push_stmts: Vec<HranaStmt> = Vec::new();

    for tag in &tags_to_push {
        let lower_name = tag.name.to_lowercase();
        if let Some(existing_remote_id) = remote_tag_name_to_id.get(&lower_name) {
            if existing_remote_id != &tag.id {
                push_stmts.push(HranaStmt {
                    sql: "UPDATE tags SET kind = ?, updated_at = ?, deleted_at = ? WHERE id = ?"
                        .to_string(),
                    args: vec![
                        hrana_text(&tag.kind),
                        hrana_text(&tag.updated_at),
                        hrana_opt_text(tag.deleted_at.as_deref()),
                        hrana_text(existing_remote_id),
                    ],
                });
                continue;
            }
        }

        remote_tag_name_to_id.insert(lower_name, tag.id.clone());
        push_stmts.push(HranaStmt {
            sql: "INSERT INTO tags (id, name, kind, updated_at, deleted_at)
                  VALUES (?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    kind = excluded.kind,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at"
                .to_string(),
            args: vec![
                hrana_text(&tag.id),
                hrana_text(&tag.name),
                hrana_text(&tag.kind),
                hrana_text(&tag.updated_at),
                hrana_opt_text(tag.deleted_at.as_deref()),
            ],
        });
    }

    for rec in &recipes_to_push {
        push_stmts.push(HranaStmt {
            sql: "INSERT INTO recipes (
                    id, title, description, image_path, source_url, servings,
                    prep_time_min, cook_time_min, ingredients_json, steps_json,
                    notes, created_at, updated_at, deleted_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    description = excluded.description,
                    image_path = excluded.image_path,
                    source_url = excluded.source_url,
                    servings = excluded.servings,
                    prep_time_min = excluded.prep_time_min,
                    cook_time_min = excluded.cook_time_min,
                    ingredients_json = excluded.ingredients_json,
                    steps_json = excluded.steps_json,
                    notes = excluded.notes,
                    created_at = excluded.created_at,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at"
                .to_string(),
            args: vec![
                hrana_text(&rec.id),
                hrana_text(&rec.title),
                hrana_opt_text(rec.description.as_deref()),
                hrana_opt_text(rec.image_path.as_deref()),
                hrana_opt_text(rec.source_url.as_deref()),
                hrana_float(rec.servings),
                hrana_opt_int(rec.prep_time_min),
                hrana_opt_int(rec.cook_time_min),
                hrana_text(&rec.ingredients_json),
                hrana_text(&rec.steps_json),
                hrana_opt_text(rec.notes.as_deref()),
                hrana_text(&rec.created_at),
                hrana_text(&rec.updated_at),
                hrana_opt_text(rec.deleted_at.as_deref()),
            ],
        });

        push_stmts.push(HranaStmt {
            sql: "DELETE FROM recipe_tags WHERE recipe_id = ?".to_string(),
            args: vec![hrana_text(&rec.id)],
        });

        let mut seen = HashSet::new();
        for tag_name in &rec.tag_names {
            let lower = tag_name.trim().to_lowercase();
            if lower.is_empty() || !seen.insert(lower.clone()) {
                continue;
            }
            if let Some(remote_tid) = remote_tag_name_to_id.get(&lower) {
                push_stmts.push(HranaStmt {
                    sql: "INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?, ?)"
                        .to_string(),
                    args: vec![hrana_text(&rec.id), hrana_text(remote_tid)],
                });
            }
        }
    }

    for item in &shopping_to_push {
        push_stmts.push(HranaStmt {
            sql: "INSERT INTO shopping_items (
                    id, name, quantity, unit, tag, checked, recipe_id,
                    created_at, updated_at, deleted_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    quantity = excluded.quantity,
                    unit = excluded.unit,
                    tag = excluded.tag,
                    checked = excluded.checked,
                    recipe_id = excluded.recipe_id,
                    created_at = excluded.created_at,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at"
                .to_string(),
            args: vec![
                hrana_text(&item.id),
                hrana_text(&item.name),
                hrana_opt_float(item.quantity),
                hrana_opt_text(item.unit.as_deref()),
                hrana_text(&item.tag),
                hrana_int(i64::from(item.checked)),
                hrana_opt_text(item.recipe_id.as_deref()),
                hrana_text(&item.created_at),
                hrana_text(&item.updated_at),
                hrana_opt_text(item.deleted_at.as_deref()),
            ],
        });
    }

    for entry in &planner_to_push {
        push_stmts.push(HranaStmt {
            sql: "INSERT INTO meal_plans (
                    id, plan_date, meal_slot, recipe_id, servings, notes,
                    created_at, updated_at, deleted_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(id) DO UPDATE SET
                    plan_date = excluded.plan_date,
                    meal_slot = excluded.meal_slot,
                    recipe_id = excluded.recipe_id,
                    servings = excluded.servings,
                    notes = excluded.notes,
                    created_at = excluded.created_at,
                    updated_at = excluded.updated_at,
                    deleted_at = excluded.deleted_at"
                .to_string(),
            args: vec![
                hrana_text(&entry.id),
                hrana_text(&entry.plan_date),
                hrana_text(&entry.meal_slot),
                hrana_text(&entry.recipe_id),
                hrana_float(entry.servings),
                hrana_opt_text(entry.notes.as_deref()),
                hrana_text(&entry.created_at),
                hrana_text(&entry.updated_at),
                hrana_opt_text(entry.deleted_at.as_deref()),
            ],
        });
    }

    for chunk in push_stmts.chunks(50) {
        execute_pipeline(&client, &pipeline_url, &config.auth_token, chunk).await?;
    }

    stats.tags_pulled = tags_to_pull.len();
    stats.tags_pushed = tags_to_push.len();
    stats.recipes_pulled = recipes_to_pull.len();
    stats.recipes_pushed = recipes_to_push.len();
    stats.shopping_pulled = shopping_to_pull.len();
    stats.shopping_pushed = shopping_to_push.len();
    stats.planner_pulled = planner_to_pull.len();
    stats.planner_pushed = planner_to_push.len();
    stats.pulled =
        stats.tags_pulled + stats.recipes_pulled + stats.shopping_pulled + stats.planner_pulled;
    stats.pushed =
        stats.tags_pushed + stats.recipes_pushed + stats.shopping_pushed + stats.planner_pushed;
    stats.synced_at = now_utc();

    Ok(stats)
}
