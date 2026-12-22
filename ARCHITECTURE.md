# ARCHITECTURE.md — Estructura y Contratos

## 1. Estructura de Carpetas
```text
/
├── AGENTS.md
├── ARCHITECTURE.md
├── SCHEMA.md
├── ROADMAP.md
├── src/                        # Frontend (React + TS)
│   ├── components/             # Componentes reutilizables (RecipeCard, BottomNav, etc.)
│   ├── pages/                  # Vistas (Home, RecipeDetail, RecipeEditor, Import, Settings)
│   ├── lib/
│   │   ├── tauri.ts            # Wrappers tipados de invoke() hacia Rust
│   │   └── types.ts            # Interfaces TS sincronizadas con structs Rust
│   ├── App.tsx
│   └── main.tsx
└── src-tauri/                  # Backend (Rust)
    ├── Cargo.toml
    └── src/
        ├── lib.rs              # Registro de comandos y setup de Tauri
        ├── db/
        │   ├── mod.rs          # Inicialización SQLite y migraciones
        │   ├── recipes.rs      # CRUD de recetas
        │   └── sync.rs         # Export/Import JSON con merge
        ├── scraper/
        │   └── jsonld.rs       # Extractor HTML -> schema.org/Recipe
        ├── ai/
        │   └── importer.rs     # Cliente HTTP hacia Gemini/OpenAI (texto/imagen/PDF)
        └── models.rs           # Structs Serialize/Deserialize
```

## 2. Contratos IPC (Tauri Commands)
El frontend **solo** se comunica con Rust mediante estos comandos en `src/lib/tauri.ts`:

### Recetas (CRUD)
- `get_recipes(query?: string, tag?: string, category?: string) -> RecipeSummary[]`
- `get_recipe_by_id(id: string) -> Recipe`
- `save_recipe(recipe: RecipeInput) -> Recipe` *(crea si no tiene id, actualiza si existe)*
- `delete_recipe(id: string) -> void` *(soft delete)*

### Importación
- `scrape_recipe_url(url: string) -> RecipeDraft`
  - Descarga HTML con `reqwest`, busca `<script type="application/ld+json">`, extrae `@type: "Recipe"` y mapea a `RecipeDraft`.
- `import_recipe_with_ai(payload: AiImportPayload) -> RecipeDraft`
  - `payload`: `{ text?: string, image_base64?: string, mime_type?: string, api_key: string, provider: "gemini" | "openai" }`.
  - Envía prompt estricto pidiendo respuesta **solo en JSON** con la estructura de `RecipeDraft`.

### Datos y Portabilidad (PC <-> Móvil)
- `export_database_json() -> string` *(devuelve ruta del archivo generado o string JSON para compartir)*
- `import_database_json(json_content: string) -> MergeStats`
  - **Regla de Merge:** Por cada registro importado (comparando por `id`):
    - Si no existe en local -> `INSERT`.
    - Si existe -> sobrescribir **solo si** `imported.updated_at > local.updated_at`.
    - Respeta `deleted_at` para propagar borrados.

## 3. Almacenamiento de Configuración (BYOK)
- La API Key de IA y preferencias (tema, proveedor) se guardan en `tauri-plugin-store` (archivo local `settings.json`), nunca en la base de datos exportable de recetas.