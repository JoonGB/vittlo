use chrono::{NaiveDate, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::models::{MealPlanEntry, MealPlanInput, MealSlot};

fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn new_uuid_v7() -> String {
    Uuid::now_v7().to_string()
}

fn validate_plan_date(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    NaiveDate::parse_from_str(trimmed, "%Y-%m-%d")
        .map(|d| d.format("%Y-%m-%d").to_string())
        .map_err(|_| format!("Fecha inválida (usa YYYY-MM-DD): {trimmed}"))
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<MealPlanEntry> {
    let slot_raw: String = row.get(2)?;
    Ok(MealPlanEntry {
        id: row.get(0)?,
        plan_date: row.get(1)?,
        meal_slot: MealSlot::from_db(&slot_raw),
        recipe_id: row.get(3)?,
        recipe_title: row.get(4)?,
        recipe_image_path: row.get(5)?,
        servings: row.get(6)?,
        notes: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
        deleted_at: row.get(10)?,
    })
}

pub fn get_meal_plans(
    conn: &Connection,
    start_date: &str,
    end_date: &str,
) -> Result<Vec<MealPlanEntry>, String> {
    let start = validate_plan_date(start_date)?;
    let end = validate_plan_date(end_date)?;

    let mut stmt = conn
        .prepare(
            "SELECT mp.id, mp.plan_date, mp.meal_slot, mp.recipe_id,
                    r.title, r.image_path, mp.servings, mp.notes,
                    mp.created_at, mp.updated_at, mp.deleted_at
             FROM meal_plans mp
             INNER JOIN recipes r ON r.id = mp.recipe_id
             WHERE mp.deleted_at IS NULL
               AND r.deleted_at IS NULL
               AND mp.plan_date >= ?1
               AND mp.plan_date <= ?2
             ORDER BY mp.plan_date ASC,
                      CASE mp.meal_slot
                        WHEN 'breakfast' THEN 1
                        WHEN 'lunch' THEN 2
                        WHEN 'dinner' THEN 3
                        WHEN 'snack' THEN 4
                        ELSE 5
                      END ASC,
                      mp.created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![start, end], map_row)
        .map_err(|e| e.to_string())?;

    let mut entries = Vec::new();
    for row in rows {
        entries.push(row.map_err(|e| e.to_string())?);
    }
    Ok(entries)
}

pub fn add_meal_plan(conn: &Connection, input: MealPlanInput) -> Result<MealPlanEntry, String> {
    let plan_date = validate_plan_date(&input.plan_date)?;
    let recipe_id = input.recipe_id.trim();
    if recipe_id.is_empty() {
        return Err("Selecciona una receta válida.".to_string());
    }

    let recipe_info: Option<(String, Option<String>, f64)> = conn
        .query_row(
            "SELECT title, image_path, servings
             FROM recipes
             WHERE id = ?1 AND deleted_at IS NULL",
            params![recipe_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (recipe_title, recipe_image_path, default_servings) =
        recipe_info.ok_or_else(|| format!("Receta no encontrada: {recipe_id}"))?;

    let servings = input
        .servings
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or(if default_servings > 0.0 {
            default_servings
        } else {
            1.0
        });
    let notes = input
        .notes
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let id = new_uuid_v7();
    let now = now_utc();

    conn.execute(
        "INSERT INTO meal_plans (
            id, plan_date, meal_slot, recipe_id, servings, notes,
            created_at, updated_at, deleted_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL)",
        params![
            id,
            plan_date,
            input.meal_slot.as_str(),
            recipe_id,
            servings,
            notes,
            now,
            now,
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(MealPlanEntry {
        id,
        plan_date,
        meal_slot: input.meal_slot,
        recipe_id: recipe_id.to_string(),
        recipe_title,
        recipe_image_path,
        servings,
        notes,
        created_at: now.clone(),
        updated_at: now,
        deleted_at: None,
    })
}

pub fn delete_meal_plan(conn: &Connection, id: &str) -> Result<(), String> {
    let now = now_utc();
    let affected = conn
        .execute(
            "UPDATE meal_plans
             SET deleted_at = ?1, updated_at = ?1
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )
        .map_err(|e| e.to_string())?;

    if affected == 0 {
        return Err(format!("Entrada de planificador no encontrada: {id}"));
    }

    Ok(())
}
