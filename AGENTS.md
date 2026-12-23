# AGENTS.md — Reglas Estrictas de Desarrollo

## 1. Contexto del Proyecto
App de recetas **local-first, sin servidor, multiplataforma** (objetivo inicial: **Android**; escalable a iOS, macOS y Windows).
Nombre temporal: `Vittlo`.

## 2. Stack Tecnológico (INMUTABLE)
- **Framework:** Tauri 2.0 (Mobile + Desktop)
- **Backend local:** Rust (Edition 2021)
- **Base de datos:** SQLite local vía `rusqlite` (o `sqlx` con SQLite) gestionada **exclusivamente desde Rust**. Prohibido acceder a SQLite desde el frontend.
- **Frontend:** React 18+ + TypeScript (strict mode) + Vite + Tailwind CSS.
- **Iconos:** `lucide-react`.
- **HTTP en Rust:** `reqwest` (con `rustls-tls` para compatibilidad móvil).

## 3. Reglas Anti-Desvío (OBLIGATORIAS)
1. **Local-first / cero servidor obligatorio:** Todo el núcleo funciona offline en el dispositivo. Las únicas llamadas externas permitidas son:
   - Scraping directo de URLs (JSON-LD) desde Rust.
   - Llamadas a API de IA (Gemini / OpenAI) usando la API Key del usuario (BYOK - Bring Your Own Key).
   - Llamadas opcionales a servicios configurados por el usuario en `settings.json` (microservicio opcional de extracción de vídeo social en Fase 3.2 y Cloud Sync opcional vía Turso/libSQL en Fase 3.3).
2. **Un solo paso a la vez:** Implementa únicamente la tarea activa de `ROADMAP.md`. No adelantes features de fases futuras.
3. **Respeto estricto al esquema:** No inventes columnas ni cambies tipos sin actualizar `SCHEMA.md`.
4. **Identificadores y borrado:**
   - Todas las claves primarias son `TEXT` con formato **UUIDv7**.
   - Todas las tablas principales llevan `created_at`, `updated_at` (ISO-8601 UTC) y `deleted_at` (nullable).
   - **Prohibido hacer `DELETE` físico** en recetas, categorías o listas. Usa siempre *soft delete* (`UPDATE ... SET deleted_at = ...`).
5. **Imágenes fuera de SQLite:** Guarda imágenes en el directorio `app_data_dir/images/{uuid}.webp` (o `.jpg`). En SQLite solo se guarda el nombre de archivo relativo.
6. **UI Mobile-First:** Diseña pensando en pantalla vertical de Android (navegación inferior fija, botones grandes táctiles, soporte de *safe areas*). Sin dependencias pesadas de UI (usa Tailwind puro).
7. **Código limpio y conciso:** No escribas comentarios obvios. No generes archivos de test salvo que se pida explícitamente. Prioriza tipado fuerte en Rust (`serde`) y TypeScript.

## 4. Flujo de Trabajo
- Al finalizar cada tarea del `ROADMAP.md` y verificar que compila, proporciona siempre al final del resumen los comandos exactos de `git add`, `git commit` (con mensaje en formato Conventional Commits) y `git push`.
