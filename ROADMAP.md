# ROADMAP.md — Plan de Ejecución Atómico

Trabaja **una sola tarea marcada con `[ ]` por turno**. Al completarla, márcala como `[x]`.

## Fase 1: MVP Funcional (Android + Local)
- [x] **1.1 Setup Base:** Inicializar Tauri 2.0 + React + TS + Tailwind + configuración Android (`tauri android init`). Verificar que compila.
- [x] **1.2 Capa de Datos Rust:** Implementar `src-tauri/src/db/mod.rs` con SQLite (`rusqlite`), ejecutar DDL de `SCHEMA.md` al arrancar y crear structs en `models.rs`.
- [x] **1.3 CRUD Rust + IPC:** Implementar comandos `get_recipes`, `get_recipe_by_id`, `save_recipe`, `delete_recipe` y wrappers en `src/lib/tauri.ts`.
- [x] **1.4 UI Core (Mobile-First):**
  - Vista `Home` (buscador, filtro por tags, grid/lista de tarjetas).
  - Vista `RecipeDetail` (ingredientes con checklist, pasos, botón escalar raciones en memoria).
  - Vista `RecipeEditor` (formulario manual para crear/editar receta).
- [ ] **1.5 Scraper Local URL (JSON-LD):** Implementar `scrape_recipe_url` en Rust y conectarlo a la vista `Import` para pre-rellenar `RecipeEditor`.
- [ ] **1.6 Importador IA (BYOK):** Implementar `import_recipe_with_ai` en Rust (soporte texto pegado + imagen/foto en base64 hacia API de Gemini) y pantalla `Settings` para guardar la API Key.
- [ ] **1.7 Portabilidad PC <-> Móvil:** Implementar `export_database_json` e `import_database_json` (con lógica de merge por `updated_at`) y botones en `Settings`.

## Fase 2: Uso Diario en Cocina
- [ ] **2.1 Modo Cocina:** Mantener pantalla encendida (Wake Lock) y texto grande en `RecipeDetail`.
- [ ] **2.2 Gestión de Imágenes Locales:** Guardar/comprimir fotos en `app_data_dir/images/` y soportar exportación en `.zip` con imágenes incluidas.
- [ ] **2.3 Lista de la Compra:** Nueva tabla `shopping_items`, añadir ingredientes desde una receta y agrupar por etiqueta.
- [ ] **2.4 Planificador Semanal:** Vista calendario simple asignando recetas a días y comidas.

## Fase 3: Escalado y Comercialización (Futuro)
- [ ] **3.1 Builds Multiplataforma:** Compilar y ajustar layout responsive para macOS, Windows e iOS.
- [ ] **3.2 Microservicio Reels/TikTok:** Backend ligero opcional para extraer audio/transcripción de vídeos sociales y pasarlo al importador IA.
- [ ] **3.3 Cloud Sync:** Sincronización automática de SQLite (Turso/libSQL o API propia) aprovechando UUIDv7 y `updated_at`.