use std::collections::HashSet;

use chrono::{SecondsFormat, Utc};
use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Transaction};
use uuid::Uuid;

use crate::models::{Ingredient, Recipe, RecipeInput, RecipeSummary, Step};

fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn new_uuid_v7() -> String {
    Uuid::now_v7().to_string()
}

fn non_empty_trimmed(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|s| !s.is_empty())
}

fn load_recipe_tags(conn: &Connection, recipe_id: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT t.name
             FROM tags t
             INNER JOIN recipe_tags rt ON rt.tag_id = t.id
             WHERE rt.recipe_id = ?1 AND t.deleted_at IS NULL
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

fn sync_recipe_tags(
    tx: &Transaction<'_>,
    recipe_id: &str,
    tags: &[String],
    now: &str,
) -> Result<(), String> {
    tx.execute(
        "DELETE FROM recipe_tags WHERE recipe_id = ?1",
        params![recipe_id],
    )
    .map_err(|e| e.to_string())?;

    let mut seen = HashSet::new();
    for raw_tag in tags {
        let name = raw_tag.trim();
        if name.is_empty() || !seen.insert(name.to_lowercase()) {
            continue;
        }

        let existing: Option<(String, Option<String>)> = tx
            .query_row(
                "SELECT id, deleted_at FROM tags WHERE name = ?1",
                params![name],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let tag_id = match existing {
            Some((id, deleted_at)) => {
                if deleted_at.is_some() {
                    tx.execute(
                        "UPDATE tags SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2",
                        params![now, id],
                    )
                    .map_err(|e| e.to_string())?;
                }
                id
            }
            None => {
                let id = new_uuid_v7();
                tx.execute(
                    "INSERT INTO tags (id, name, kind, updated_at, deleted_at)
                     VALUES (?1, ?2, 'tag', ?3, NULL)",
                    params![id, name, now],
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

pub fn get_recipes(
    conn: &Connection,
    query: Option<&str>,
    tag: Option<&str>,
    category: Option<&str>,
) -> Result<Vec<RecipeSummary>, String> {
    let mut sql = String::from(
        "SELECT r.id, r.title, r.description, r.image_path, r.servings,
                r.prep_time_min, r.cook_time_min, r.updated_at
         FROM recipes r
         WHERE r.deleted_at IS NULL",
    );
    let mut bind_values: Vec<String> = Vec::new();

    if let Some(q) = non_empty_trimmed(query) {
        let idx = bind_values.len() + 1;
        sql.push_str(&format!(
            " AND (LOWER(r.title) LIKE LOWER(?{idx})
               OR LOWER(COALESCE(r.description, '')) LIKE LOWER(?{idx})
               OR LOWER(r.ingredients_json) LIKE LOWER(?{idx})
               OR LOWER(COALESCE(r.notes, '')) LIKE LOWER(?{idx}))"
        ));
        bind_values.push(format!("%{q}%"));
    }

    if let Some(t) = non_empty_trimmed(tag) {
        let idx = bind_values.len() + 1;
        sql.push_str(&format!(
            " AND EXISTS (
                SELECT 1
                FROM recipe_tags rt
                INNER JOIN tags tg ON tg.id = rt.tag_id
                WHERE rt.recipe_id = r.id
                  AND tg.deleted_at IS NULL
                  AND LOWER(tg.name) = LOWER(?{idx})
              )"
        ));
        bind_values.push(t.to_string());
    }

    if let Some(c) = non_empty_trimmed(category) {
        let idx = bind_values.len() + 1;
        sql.push_str(&format!(
            " AND EXISTS (
                SELECT 1
                FROM recipe_tags rt
                INNER JOIN tags tg ON tg.id = rt.tag_id
                WHERE rt.recipe_id = r.id
                  AND tg.deleted_at IS NULL
                  AND tg.kind = 'category'
                  AND LOWER(tg.name) = LOWER(?{idx})
              )"
        ));
        bind_values.push(c.to_string());
    }

    sql.push_str(" ORDER BY r.updated_at DESC");

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params_from_iter(bind_values.iter()), |row| {
            Ok(RecipeSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                description: row.get(2)?,
                image_path: row.get(3)?,
                servings: row.get(4)?,
                prep_time_min: row.get(5)?,
                cook_time_min: row.get(6)?,
                tags: Vec::new(),
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut recipes = Vec::new();
    for row in rows {
        let mut summary = row.map_err(|e| e.to_string())?;
        summary.tags = load_recipe_tags(conn, &summary.id)?;
        recipes.push(summary);
    }

    Ok(recipes)
}

pub fn get_recipe_by_id(conn: &Connection, id: &str) -> Result<Recipe, String> {
    let row = conn
        .query_row(
            "SELECT id, title, description, image_path, source_url, servings,
                    prep_time_min, cook_time_min, ingredients_json, steps_json,
                    notes, created_at, updated_at, deleted_at
             FROM recipes
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |row| {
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
            },
        )
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("Recipe not found: {id}"))?;

    let ingredients: Vec<Ingredient> =
        serde_json::from_str(&row.8).map_err(|e| format!("Invalid ingredients_json: {e}"))?;
    let steps: Vec<Step> =
        serde_json::from_str(&row.9).map_err(|e| format!("Invalid steps_json: {e}"))?;
    let tags = load_recipe_tags(conn, &row.0)?;

    Ok(Recipe {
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
    })
}

pub fn save_recipe(conn: &mut Connection, input: RecipeInput) -> Result<Recipe, String> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("Recipe title cannot be empty".to_string());
    }

    let servings = if input.servings.is_finite() && input.servings > 0.0 {
        input.servings
    } else {
        1.0
    };

    let ingredients_json =
        serde_json::to_string(&input.ingredients).map_err(|e| e.to_string())?;
    let steps_json = serde_json::to_string(&input.steps).map_err(|e| e.to_string())?;
    let now = now_utc();

    let tx = conn.transaction().map_err(|e| e.to_string())?;

    let existing_id = non_empty_trimmed(input.id.as_deref()).map(str::to_string);
    let recipe_id = match existing_id {
        Some(id) => {
            let exists: Option<String> = tx
                .query_row(
                    "SELECT id FROM recipes WHERE id = ?1",
                    params![id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            if exists.is_some() {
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
                         updated_at = ?11,
                         deleted_at = NULL
                     WHERE id = ?12",
                    params![
                        title,
                        input.description,
                        input.image_path,
                        input.source_url,
                        servings,
                        input.prep_time_min,
                        input.cook_time_min,
                        ingredients_json,
                        steps_json,
                        input.notes,
                        now,
                        id,
                    ],
                )
                .map_err(|e| e.to_string())?;
            } else {
                tx.execute(
                    "INSERT INTO recipes (
                        id, title, description, image_path, source_url, servings,
                        prep_time_min, cook_time_min, ingredients_json, steps_json,
                        notes, created_at, updated_at, deleted_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, NULL)",
                    params![
                        id,
                        title,
                        input.description,
                        input.image_path,
                        input.source_url,
                        servings,
                        input.prep_time_min,
                        input.cook_time_min,
                        ingredients_json,
                        steps_json,
                        input.notes,
                        now,
                        now,
                    ],
                )
                .map_err(|e| e.to_string())?;
            }
            id
        }
        None => {
            let id = new_uuid_v7();
            tx.execute(
                "INSERT INTO recipes (
                    id, title, description, image_path, source_url, servings,
                    prep_time_min, cook_time_min, ingredients_json, steps_json,
                    notes, created_at, updated_at, deleted_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, NULL)",
                params![
                    id,
                    title,
                    input.description,
                    input.image_path,
                    input.source_url,
                    servings,
                    input.prep_time_min,
                    input.cook_time_min,
                    ingredients_json,
                    steps_json,
                    input.notes,
                    now,
                    now,
                ],
            )
            .map_err(|e| e.to_string())?;
            id
        }
    };

    sync_recipe_tags(&tx, &recipe_id, &input.tags, &now)?;
    tx.commit().map_err(|e| e.to_string())?;

    get_recipe_by_id(conn, &recipe_id)
}

pub fn delete_recipe(conn: &Connection, id: &str) -> Result<(), String> {
    let now = now_utc();
    let affected = conn
        .execute(
            "UPDATE recipes
             SET deleted_at = ?1, updated_at = ?1
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )
        .map_err(|e| e.to_string())?;

    if affected == 0 {
        return Err(format!("Recipe not found: {id}"));
    }

    Ok(())
}
