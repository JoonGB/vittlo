use std::collections::HashSet;
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::Path;

use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use chrono::{DateTime, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::images::{images_dir, sanitize_image_filename, strip_base64_prefix};
use crate::models::{BackupPayload, Ingredient, MergeStats, Recipe, Step, Tag, TagKind};

const CURRENT_SCHEMA_VERSION: u32 = 1;
const BACKUP_JSON_ENTRY: &str = "recetario_backup.json";

fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn is_newer_timestamp(imported: &str, local: &str) -> bool {
    match (
        DateTime::parse_from_rfc3339(imported),
        DateTime::parse_from_rfc3339(local),
    ) {
        (Ok(imp), Ok(loc)) => imp > loc,
        _ => imported > local,
    }
}

fn parse_tag_kind(raw: &str) -> TagKind {
    match raw.trim().to_ascii_lowercase().as_str() {
        "category" => TagKind::Category,
        "tool" => TagKind::Tool,
        _ => TagKind::Tag,
    }
}

fn load_all_recipe_tags(conn: &Connection, recipe_id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT t.name
             FROM tags t
             INNER JOIN recipe_tags rt ON rt.tag_id = t.id
             WHERE rt.recipe_id = ?1
             ORDER BY t.name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![recipe_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut tags = Vec::new();
    for row in rows {
        tags.push(row.map_err(|e| e.to_string())?);
    }
    Ok(tags)
}

pub fn export_database_json(conn: &Connection) -> Result<String, String> {
    let mut recipe_stmt = conn
        .prepare(
            "SELECT id, title, description, image_path, source_url, servings,
                    prep_time_min, cook_time_min, ingredients_json, steps_json,
                    notes, created_at, updated_at, deleted_at
             FROM recipes
             ORDER BY created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let recipe_rows = recipe_stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
                row.get::<_, f64>(5)?,
                row.get::<_, Option<i32>>(6)?,
                row.get::<_, Option<i32>>(7)?,
                row.get::<_, String>(8)?,
                row.get::<_, String>(9)?,
                row.get::<_, Option<String>>(10)?,
                row.get::<_, String>(11)?,
                row.get::<_, String>(12)?,
                row.get::<_, Option<String>>(13)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut recipes = Vec::new();
    for row_res in recipe_rows {
        let row = row_res.map_err(|e| e.to_string())?;
        let ingredients: Vec<Ingredient> =
            serde_json::from_str(&row.8).map_err(|e| format!("Invalid ingredients_json: {e}"))?;
        let steps: Vec<Step> =
            serde_json::from_str(&row.9).map_err(|e| format!("Invalid steps_json: {e}"))?;
        let tags = load_all_recipe_tags(conn, &row.0)?;

        recipes.push(Recipe {
            id: row.0,
            title: row.1,
            description: row.2,
            image_path: row.3,
            source_url: row.4,
            servings: row.5,
            prep_time_min: row.6,
            cook_time_min: row.7,
            ingredients,
            steps,
            tags,
            notes: row.10,
            created_at: row.11,
            updated_at: row.12,
            deleted_at: row.13,
        });
    }

    let mut tag_stmt = conn
        .prepare(
            "SELECT id, name, kind, updated_at, deleted_at
             FROM tags
             ORDER BY name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let tag_rows = tag_stmt
        .query_map([], |row| {
            let kind_raw: String = row.get(2)?;
            Ok(Tag {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_tag_kind(&kind_raw),
                updated_at: row.get(3)?,
                deleted_at: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut tags = Vec::new();
    for row_res in tag_rows {
        tags.push(row_res.map_err(|e| e.to_string())?);
    }

    let payload = BackupPayload {
        schema_version: CURRENT_SCHEMA_VERSION,
        exported_at: now_utc(),
        recipes,
        tags,
    };

    serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())
}

fn sync_imported_recipe_tags(
    tx: &Transaction<'_>,
    recipe_id: &str,
    tag_names: &[String],
    fallback_updated_at: &str,
) -> Result<(), String> {
    tx.execute(
        "DELETE FROM recipe_tags WHERE recipe_id = ?1",
        params![recipe_id],
    )
    .map_err(|e| e.to_string())?;

    let mut seen = HashSet::new();
    for raw_name in tag_names {
        let name = raw_name.trim();
        if name.is_empty() || !seen.insert(name.to_lowercase()) {
            continue;
        }

        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM tags WHERE name = ?1",
                params![name],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let tag_id = match existing_id {
            Some(id) => id,
            None => {
                let id = Uuid::now_v7().to_string();
                tx.execute(
                    "INSERT INTO tags (id, name, kind, updated_at, deleted_at)
                     VALUES (?1, ?2, 'tag', ?3, NULL)",
                    params![id, name, fallback_updated_at],
                )
                .map_err(|e| e.to_string())?;
                id
            }
        };

        tx.execute(
            "INSERT OR IGNORE INTO recipe_tags (recipe_id, tag_id) VALUES (?1, ?2)",
            params![recipe_id, tag_id],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub fn import_database_json(
    conn: &mut Connection,
    json_content: &str,
) -> Result<MergeStats, String> {
    let backup: BackupPayload = serde_json::from_str(json_content)
        .map_err(|e| format!("El archivo JSON no tiene un formato de copia válido: {e}"))?;

    if backup.schema_version != CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "Versión de copia no soportada: {} (esperada: {})",
            backup.schema_version, CURRENT_SCHEMA_VERSION
        ));
    }

    let mut stats = MergeStats::default();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    for tag in &backup.tags {
        let id = tag.id.trim();
        let name = tag.name.trim();
        if id.is_empty() || name.is_empty() {
            stats.tags_skipped += 1;
            continue;
        }

        let local_by_id: Option<String> = tx
            .query_row(
                "SELECT updated_at FROM tags WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(local_updated_at) = local_by_id {
            if is_newer_timestamp(&tag.updated_at, &local_updated_at) {
                let name_taken_by_other: Option<String> = tx
                    .query_row(
                        "SELECT id FROM tags WHERE name = ?1 AND id != ?2",
                        params![name, id],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;

                if name_taken_by_other.is_none() {
                    tx.execute(
                        "UPDATE tags
                         SET name = ?1, kind = ?2, updated_at = ?3, deleted_at = ?4
                         WHERE id = ?5",
                        params![name, tag.kind.as_str(), tag.updated_at, tag.deleted_at, id],
                    )
                    .map_err(|e| e.to_string())?;
                } else {
                    tx.execute(
                        "UPDATE tags
                         SET kind = ?1, updated_at = ?2, deleted_at = ?3
                         WHERE id = ?4",
                        params![tag.kind.as_str(), tag.updated_at, tag.deleted_at, id],
                    )
                    .map_err(|e| e.to_string())?;
                }
                stats.tags_updated += 1;
            } else {
                stats.tags_skipped += 1;
            }
            continue;
        }

        let local_by_name: Option<(String, String)> = tx
            .query_row(
                "SELECT id, updated_at FROM tags WHERE name = ?1",
                params![name],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some((local_id, local_updated_at)) = local_by_name {
            if is_newer_timestamp(&tag.updated_at, &local_updated_at) {
                tx.execute(
                    "UPDATE tags
                     SET kind = ?1, updated_at = ?2, deleted_at = ?3
                     WHERE id = ?4",
                    params![tag.kind.as_str(), tag.updated_at, tag.deleted_at, local_id],
                )
                .map_err(|e| e.to_string())?;
                stats.tags_updated += 1;
            } else {
                stats.tags_skipped += 1;
            }
        } else {
            tx.execute(
                "INSERT INTO tags (id, name, kind, updated_at, deleted_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, name, tag.kind.as_str(), tag.updated_at, tag.deleted_at],
            )
            .map_err(|e| e.to_string())?;
            stats.tags_inserted += 1;
        }
    }

    for recipe in &backup.recipes {
        let id = recipe.id.trim();
        let title = recipe.title.trim();
        if id.is_empty() || title.is_empty() {
            stats.recipes_skipped += 1;
            continue;
        }

        let servings = if recipe.servings.is_finite() && recipe.servings > 0.0 {
            recipe.servings
        } else {
            1.0
        };
        let ingredients_json =
            serde_json::to_string(&recipe.ingredients).map_err(|e| e.to_string())?;
        let steps_json = serde_json::to_string(&recipe.steps).map_err(|e| e.to_string())?;

        let local_updated_at: Option<String> = tx
            .query_row(
                "SELECT updated_at FROM recipes WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match local_updated_at {
            None => {
                tx.execute(
                    "INSERT INTO recipes (
                        id, title, description, image_path, source_url, servings,
                        prep_time_min, cook_time_min, ingredients_json, steps_json,
                        notes, created_at, updated_at, deleted_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                    params![
                        id,
                        title,
                        recipe.description,
                        recipe.image_path,
                        recipe.source_url,
                        servings,
                        recipe.prep_time_min,
                        recipe.cook_time_min,
                        ingredients_json,
                        steps_json,
                        recipe.notes,
                        recipe.created_at,
                        recipe.updated_at,
                        recipe.deleted_at,
                    ],
                )
                .map_err(|e| e.to_string())?;
                sync_imported_recipe_tags(&tx, id, &recipe.tags, &recipe.updated_at)?;
                stats.recipes_inserted += 1;
            }
            Some(local_ts) => {
                if is_newer_timestamp(&recipe.updated_at, &local_ts) {
                    tx.execute(
                        "UPDATE recipes
                         SET title = ?1,
                             description = ?2,
                             image_path = ?3,
                             source_url = ?4,
                             servings = ?5,
                             prep_time_min = ?6,
                             cook_time_min = ?7,
                             ingredients_json = ?8,
                             steps_json = ?9,
                             notes = ?10,
                             created_at = ?11,
                             updated_at = ?12,
                             deleted_at = ?13
                         WHERE id = ?14",
                        params![
                            title,
                            recipe.description,
                            recipe.image_path,
                            recipe.source_url,
                            servings,
                            recipe.prep_time_min,
                            recipe.cook_time_min,
                            ingredients_json,
                            steps_json,
                            recipe.notes,
                            recipe.created_at,
                            recipe.updated_at,
                            recipe.deleted_at,
                            id,
                        ],
                    )
                    .map_err(|e| e.to_string())?;
                    sync_imported_recipe_tags(&tx, id, &recipe.tags, &recipe.updated_at)?;
                    stats.recipes_updated += 1;
                } else {
                    stats.recipes_skipped += 1;
                }
            }
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(stats)
}

pub fn export_database_zip(conn: &Connection, app_data_dir: &Path) -> Result<String, String> {
    let json_content = export_database_json(conn)?;
    let backup: BackupPayload = serde_json::from_str(&json_content).map_err(|e| e.to_string())?;

    let mut buffer = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut buffer);

        let json_options =
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        zip.start_file(BACKUP_JSON_ENTRY, json_options)
            .map_err(|e| format!("Error al crear el ZIP: {e}"))?;
        zip.write_all(json_content.as_bytes())
            .map_err(|e| format!("Error al escribir JSON en ZIP: {e}"))?;

        let img_dir = app_data_dir.join("images");
        let img_options =
            SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        let mut written_images = HashSet::new();

        for recipe in &backup.recipes {
            let Some(raw_path) = recipe.image_path.as_deref() else {
                continue;
            };
            let Ok(filename) = sanitize_image_filename(raw_path) else {
                continue;
            };
            if !written_images.insert(filename.to_string()) {
                continue;
            }
            let full_path = img_dir.join(filename);
            if !full_path.exists() {
                continue;
            }
            let bytes = fs::read(&full_path)
                .map_err(|e| format!("Error al leer imagen {filename}: {e}"))?;
            zip.start_file(format!("images/{filename}"), img_options)
                .map_err(|e| format!("Error al añadir imagen al ZIP: {e}"))?;
            zip.write_all(&bytes)
                .map_err(|e| format!("Error al escribir imagen en ZIP: {e}"))?;
        }

        zip.finish()
            .map_err(|e| format!("Error al finalizar el archivo ZIP: {e}"))?;
    }

    Ok(BASE64_STANDARD.encode(buffer.into_inner()))
}

pub fn import_database_zip(
    conn: &mut Connection,
    app_data_dir: &Path,
    zip_base64: &str,
) -> Result<MergeStats, String> {
    let clean_b64 = strip_base64_prefix(zip_base64);
    let zip_bytes = BASE64_STANDARD
        .decode(clean_b64)
        .map_err(|e| format!("Archivo ZIP base64 inválido: {e}"))?;

    let mut archive = ZipArchive::new(Cursor::new(zip_bytes))
        .map_err(|e| format!("No se pudo abrir el archivo ZIP: {e}"))?;

    let mut json_content = String::new();
    {
        let mut json_entry = archive
            .by_name(BACKUP_JSON_ENTRY)
            .map_err(|_| format!("El archivo ZIP no contiene {BACKUP_JSON_ENTRY}."))?;
        json_entry
            .read_to_string(&mut json_content)
            .map_err(|e| format!("Error al leer {BACKUP_JSON_ENTRY} del ZIP: {e}"))?;
    }

    let stats = import_database_json(conn, &json_content)?;

    let target_img_dir = images_dir(app_data_dir)?;
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Error al leer entrada del ZIP: {e}"))?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        let Some(relative) = name.strip_prefix("images/") else {
            continue;
        };
        let Ok(filename) = sanitize_image_filename(relative) else {
            continue;
        };
        let dest = target_img_dir.join(filename);
        if dest.exists() {
            continue;
        }
        let mut bytes = Vec::new();
        entry
            .read_to_end(&mut bytes)
            .map_err(|e| format!("Error al extraer imagen {filename}: {e}"))?;
        fs::write(&dest, &bytes)
            .map_err(|e| format!("Error al guardar imagen extraída {filename}: {e}"))?;
    }

    Ok(stats)
}
