use chrono::{SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::models::{ShoppingItem, ShoppingItemInput};

const DEFAULT_TAG: &str = "General";

fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn new_uuid_v7() -> String {
    Uuid::now_v7().to_string()
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ShoppingItem> {
    let checked_int: i32 = row.get(5)?;
    Ok(ShoppingItem {
        id: row.get(0)?,
        name: row.get(1)?,
        quantity: row.get(2)?,
        unit: row.get(3)?,
        tag: row.get(4)?,
        checked: checked_int != 0,
        recipe_id: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        deleted_at: row.get(9)?,
    })
}

pub fn get_shopping_items(conn: &Connection) -> Result<Vec<ShoppingItem>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, quantity, unit, tag, checked, recipe_id,
                    created_at, updated_at, deleted_at
             FROM shopping_items
             WHERE deleted_at IS NULL
             ORDER BY checked ASC, tag COLLATE NOCASE ASC, name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], map_row)
        .map_err(|e| e.to_string())?;

    let mut items = Vec::new();
    for row in rows {
        items.push(row.map_err(|e| e.to_string())?);
    }
    Ok(items)
}

pub fn add_shopping_items(
    conn: &mut Connection,
    inputs: Vec<ShoppingItemInput>,
) -> Result<Vec<ShoppingItem>, String> {
    let now = now_utc();
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    for input in inputs {
        let name = input.name.trim();
        if name.is_empty() {
            continue;
        }

        let unit = input
            .unit
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let tag = input
            .tag
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_TAG);
        let quantity = input.quantity.filter(|q| q.is_finite() && *q > 0.0);
        let recipe_id = input
            .recipe_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        let existing: Option<(String, Option<f64>)> = tx
            .query_row(
                "SELECT id, quantity
                 FROM shopping_items
                 WHERE deleted_at IS NULL
                   AND checked = 0
                   AND LOWER(name) = LOWER(?1)
                   AND LOWER(COALESCE(unit, '')) = LOWER(?2)
                   AND LOWER(tag) = LOWER(?3)
                 LIMIT 1",
                params![name, unit.as_deref().unwrap_or(""), tag],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match existing {
            Some((existing_id, existing_qty)) => {
                let merged_qty = match (existing_qty, quantity) {
                    (Some(a), Some(b)) => Some(((a + b) * 100.0).round() / 100.0),
                    (Some(a), None) => Some(a),
                    (None, Some(b)) => Some(b),
                    (None, None) => None,
                };
                tx.execute(
                    "UPDATE shopping_items
                     SET quantity = ?1, updated_at = ?2
                     WHERE id = ?3",
                    params![merged_qty, now, existing_id],
                )
                .map_err(|e| e.to_string())?;
            }
            None => {
                let id = new_uuid_v7();
                tx.execute(
                    "INSERT INTO shopping_items (
                        id, name, quantity, unit, tag, checked, recipe_id,
                        created_at, updated_at, deleted_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?8, NULL)",
                    params![id, name, quantity, unit, tag, recipe_id, now, now],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    get_shopping_items(conn)
}

pub fn toggle_shopping_item(
    conn: &Connection,
    id: &str,
    checked: bool,
) -> Result<ShoppingItem, String> {
    let now = now_utc();
    let checked_int = if checked { 1 } else { 0 };
    let affected = conn
        .execute(
            "UPDATE shopping_items
             SET checked = ?1, updated_at = ?2
             WHERE id = ?3 AND deleted_at IS NULL",
            params![checked_int, now, id],
        )
        .map_err(|e| e.to_string())?;

    if affected == 0 {
        return Err(format!("Shopping item not found: {id}"));
    }

    conn.query_row(
        "SELECT id, name, quantity, unit, tag, checked, recipe_id,
                created_at, updated_at, deleted_at
         FROM shopping_items
         WHERE id = ?1",
        params![id],
        map_row,
    )
    .map_err(|e| e.to_string())
}

pub fn delete_shopping_item(conn: &Connection, id: &str) -> Result<(), String> {
    let now = now_utc();
    let affected = conn
        .execute(
            "UPDATE shopping_items
             SET deleted_at = ?1, updated_at = ?1
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )
        .map_err(|e| e.to_string())?;

    if affected == 0 {
        return Err(format!("Shopping item not found: {id}"));
    }

    Ok(())
}

pub fn clear_checked_shopping_items(conn: &Connection) -> Result<usize, String> {
    let now = now_utc();
    let affected = conn
        .execute(
            "UPDATE shopping_items
             SET deleted_at = ?1, updated_at = ?1
             WHERE checked = 1 AND deleted_at IS NULL",
            params![now],
        )
        .map_err(|e| e.to_string())?;

    Ok(affected)
}
