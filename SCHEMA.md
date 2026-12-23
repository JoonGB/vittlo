# SCHEMA.md — SQLite DDL y Modelos

## 1. SQLite DDL (Migración Inicial `v1`)
Activar siempre `PRAGMA foreign_keys = ON;`.

```sql
CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY,              -- UUIDv7
    title TEXT NOT NULL,
    description TEXT,
    image_path TEXT,                  -- Nombre de archivo relativo en app_data_dir/images/
    source_url TEXT,
    servings REAL DEFAULT 1,
    prep_time_min INTEGER,
    cook_time_min INTEGER,
    ingredients_json TEXT NOT NULL,   -- JSON array de Ingredient
    steps_json TEXT NOT NULL,         -- JSON array de Step
    notes TEXT,
    created_at TEXT NOT NULL,         -- ISO-8601 UTC
    updated_at TEXT NOT NULL,         -- ISO-8601 UTC
    deleted_at TEXT                   -- NULL si activo, ISO-8601 UTC si borrado
);

CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,              -- UUIDv7
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'tag', -- 'category' | 'tag' | 'tool'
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
```

### Migración `v2` (`shopping_items`)
```sql
CREATE TABLE IF NOT EXISTS shopping_items (
    id TEXT PRIMARY KEY,              -- UUIDv7
    name TEXT NOT NULL,
    quantity REAL,
    unit TEXT,
    tag TEXT NOT NULL DEFAULT 'General', -- Etiqueta para agrupar en la lista
    checked INTEGER NOT NULL DEFAULT 0,  -- 0 = pendiente, 1 = comprado
    recipe_id TEXT,                      -- Referencia opcional a la receta de origen
    created_at TEXT NOT NULL,            -- ISO-8601 UTC
    updated_at TEXT NOT NULL,            -- ISO-8601 UTC
    deleted_at TEXT,                     -- NULL si activo, ISO-8601 UTC si borrado
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_shopping_deleted ON shopping_items(deleted_at);
CREATE INDEX IF NOT EXISTS idx_shopping_tag ON shopping_items(tag);
```

### Migración `v3` (`meal_plans`)
```sql
CREATE TABLE IF NOT EXISTS meal_plans (
    id TEXT PRIMARY KEY,              -- UUIDv7
    plan_date TEXT NOT NULL,          -- Fecha local YYYY-MM-DD
    meal_slot TEXT NOT NULL,          -- 'breakfast' | 'lunch' | 'dinner' | 'snack'
    recipe_id TEXT NOT NULL,
    servings REAL DEFAULT 1,
    notes TEXT,
    created_at TEXT NOT NULL,         -- ISO-8601 UTC
    updated_at TEXT NOT NULL,         -- ISO-8601 UTC
    deleted_at TEXT,                  -- NULL si activo, ISO-8601 UTC si borrado
    FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_meal_plans_date ON meal_plans(plan_date);
CREATE INDEX IF NOT EXISTS idx_meal_plans_deleted ON meal_plans(deleted_at);
```

> **Decisión de diseño:** `ingredients_json` y `steps_json` se guardan como JSON dentro de `recipes` para hacer las lecturas, el escalado y el export/import ultra rápidos y sin joins complejos en el MVP.

## 2. Modelos de Datos (TypeScript / Rust)

```ts
export interface Ingredient {
  name: string;
  quantity: number | null;
  unit: string | null;
  note?: string;
}

export interface Step {
  order: number;
  instruction: string;
}

export interface Recipe {
  id: string;
  title: string;
  description?: string | null;
  image_path?: string | null;
  source_url?: string | null;
  servings: number;
  prep_time_min?: number | null;
  cook_time_min?: number | null;
  ingredients: Ingredient[];
  steps: Step[];
  tags: string[]; // Nombres de tags/categorías
  notes?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export type RecipeDraft = Omit<Recipe, 'id' | 'created_at' | 'updated_at' | 'deleted_at'>;

export interface ShoppingItem {
  id: string;
  name: string;
  quantity?: number | null;
  unit?: string | null;
  tag: string;
  checked: boolean;
  recipe_id?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface MealPlanEntry {
  id: string;
  plan_date: string;
  meal_slot: MealSlot;
  recipe_id: string;
  recipe_title: string;
  recipe_image_path?: string | null;
  servings: number;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}
```

## 3. Formato de Archivo de Exportación (`recetario_backup.json`)
```json
{
  "schema_version": 1,
  "exported_at": "2026-01-01T12:00:00Z",
  "recipes": [],
  "tags": []
}
```