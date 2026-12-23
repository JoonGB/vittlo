pub mod cloud_sync;
pub mod planner;
pub mod recipes;
pub mod shopping;
pub mod sync;

use std::fs;
use std::path::Path;
use std::sync::{Mutex, MutexGuard};

use rusqlite::Connection;

const DB_FILE_NAME: &str = "vittlo.db";

const MIGRATION_V1: &str = r#"
CREATE TABLE IF NOT EXISTS recipes (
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
);

CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'tag',
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS recipe_tags (
    recipe_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    PRIMARY KEY (recipe_id, tag_id),
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_recipes_updated ON recipes(updated_at);
CREATE INDEX IF NOT EXISTS idx_recipes_deleted ON recipes(deleted_at);
"#;

const MIGRATION_V2: &str = r#"
CREATE TABLE IF NOT EXISTS shopping_items (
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
);

CREATE INDEX IF NOT EXISTS idx_shopping_deleted ON shopping_items(deleted_at);
CREATE INDEX IF NOT EXISTS idx_shopping_tag ON shopping_items(tag);
"#;

const MIGRATION_V3: &str = r#"
CREATE TABLE IF NOT EXISTS meal_plans (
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
);

CREATE INDEX IF NOT EXISTS idx_meal_plans_date ON meal_plans(plan_date);
CREATE INDEX IF NOT EXISTS idx_meal_plans_deleted ON meal_plans(deleted_at);
"#;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn init(app_data_dir: &Path) -> Result<Self, Box<dyn std::error::Error>> {
        fs::create_dir_all(app_data_dir)?;
        let db_path = app_data_dir.join(DB_FILE_NAME);
        let mut conn = Connection::open(db_path)?;

        conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")?;
        run_migrations(&mut conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn conn(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.conn
            .lock()
            .map_err(|err| format!("database mutex poisoned: {err}"))
    }
}

fn run_migrations(conn: &mut Connection) -> Result<(), rusqlite::Error> {
    let version: i32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;

    if version < 1 {
        let tx = conn.transaction()?;
        tx.execute_batch(MIGRATION_V1)?;
        tx.pragma_update(None, "user_version", 1)?;
        tx.commit()?;
    }

    if version < 2 {
        let tx = conn.transaction()?;
        tx.execute_batch(MIGRATION_V2)?;
        tx.pragma_update(None, "user_version", 2)?;
        tx.commit()?;
    }

    if version < 3 {
        let tx = conn.transaction()?;
        tx.execute_batch(MIGRATION_V3)?;
        tx.pragma_update(None, "user_version", 3)?;
        tx.commit()?;
    }

    Ok(())
}
