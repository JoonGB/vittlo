pub mod ai;
pub mod db;
pub mod images;
pub mod models;
pub mod scraper;

use tauri::{AppHandle, Manager, State};

use crate::db::Database;
use crate::models::{
    AiImportPayload, CloudSyncConfig, CloudSyncStats, MealPlanEntry, MealPlanInput, MergeStats,
    Recipe, RecipeDraft, RecipeInput, RecipeSummary, ShoppingItem, ShoppingItemInput,
    SocialImportPayload,
};

#[tauri::command]
fn get_recipes(
    db: State<'_, Database>,
    query: Option<String>,
    tag: Option<String>,
    category: Option<String>,
) -> Result<Vec<RecipeSummary>, String> {
    let conn = db.conn()?;
    db::recipes::get_recipes(&conn, query.as_deref(), tag.as_deref(), category.as_deref())
}

#[tauri::command]
fn get_recipe_by_id(db: State<'_, Database>, id: String) -> Result<Recipe, String> {
    let conn = db.conn()?;
    db::recipes::get_recipe_by_id(&conn, &id)
}

#[tauri::command]
fn save_recipe(db: State<'_, Database>, recipe: RecipeInput) -> Result<Recipe, String> {
    let mut conn = db.conn()?;
    db::recipes::save_recipe(&mut conn, recipe)
}

#[tauri::command]
fn delete_recipe(db: State<'_, Database>, id: String) -> Result<(), String> {
    let conn = db.conn()?;
    db::recipes::delete_recipe(&conn, &id)
}

#[tauri::command]
async fn scrape_recipe_url(url: String) -> Result<RecipeDraft, String> {
    scraper::jsonld::scrape_recipe_url(&url).await
}

#[tauri::command]
async fn import_recipe_with_ai(payload: AiImportPayload) -> Result<RecipeDraft, String> {
    ai::importer::import_recipe_with_ai(payload).await
}

#[tauri::command]
async fn import_recipe_from_social(payload: SocialImportPayload) -> Result<RecipeDraft, String> {
    ai::social::import_recipe_from_social(payload).await
}

#[tauri::command]
fn export_database_json(db: State<'_, Database>) -> Result<String, String> {
    let conn = db.conn()?;
    db::sync::export_database_json(&conn)
}

#[tauri::command]
fn import_database_json(
    db: State<'_, Database>,
    json_content: String,
) -> Result<MergeStats, String> {
    let mut conn = db.conn()?;
    db::sync::import_database_json(&mut conn, &json_content)
}

#[tauri::command]
fn save_recipe_image(app: AppHandle, image_base64: String) -> Result<String, String> {
    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    images::save_compressed_image(&app_data_dir, &image_base64)
}

#[tauri::command]
fn get_recipe_image_data_url(
    app: AppHandle,
    image_path: String,
) -> Result<Option<String>, String> {
    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    images::read_image_data_url(&app_data_dir, &image_path)
}

#[tauri::command]
fn export_database_zip(app: AppHandle, db: State<'_, Database>) -> Result<String, String> {
    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let conn = db.conn()?;
    db::sync::export_database_zip(&conn, &app_data_dir)
}

#[tauri::command]
fn import_database_zip(
    app: AppHandle,
    db: State<'_, Database>,
    zip_base64: String,
) -> Result<MergeStats, String> {
    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut conn = db.conn()?;
    db::sync::import_database_zip(&mut conn, &app_data_dir, &zip_base64)
}

#[tauri::command]
fn get_shopping_items(db: State<'_, Database>) -> Result<Vec<ShoppingItem>, String> {
    let conn = db.conn()?;
    db::shopping::get_shopping_items(&conn)
}

#[tauri::command]
fn add_shopping_items(
    db: State<'_, Database>,
    items: Vec<ShoppingItemInput>,
) -> Result<Vec<ShoppingItem>, String> {
    let mut conn = db.conn()?;
    db::shopping::add_shopping_items(&mut conn, items)
}

#[tauri::command]
fn toggle_shopping_item(
    db: State<'_, Database>,
    id: String,
    checked: bool,
) -> Result<ShoppingItem, String> {
    let conn = db.conn()?;
    db::shopping::toggle_shopping_item(&conn, &id, checked)
}

#[tauri::command]
fn delete_shopping_item(db: State<'_, Database>, id: String) -> Result<(), String> {
    let conn = db.conn()?;
    db::shopping::delete_shopping_item(&conn, &id)
}

#[tauri::command]
fn clear_checked_shopping_items(db: State<'_, Database>) -> Result<usize, String> {
    let conn = db.conn()?;
    db::shopping::clear_checked_shopping_items(&conn)
}

#[tauri::command]
fn get_meal_plans(
    db: State<'_, Database>,
    start_date: String,
    end_date: String,
) -> Result<Vec<MealPlanEntry>, String> {
    let conn = db.conn()?;
    db::planner::get_meal_plans(&conn, &start_date, &end_date)
}

#[tauri::command]
fn add_meal_plan(db: State<'_, Database>, input: MealPlanInput) -> Result<MealPlanEntry, String> {
    let conn = db.conn()?;
    db::planner::add_meal_plan(&conn, input)
}

#[tauri::command]
fn delete_meal_plan(db: State<'_, Database>, id: String) -> Result<(), String> {
    let conn = db.conn()?;
    db::planner::delete_meal_plan(&conn, &id)
}

#[tauri::command]
async fn test_cloud_sync(config: CloudSyncConfig) -> Result<String, String> {
    db::cloud_sync::test_connection(config).await
}

#[tauri::command]
async fn sync_with_cloud(
    db: State<'_, Database>,
    config: CloudSyncConfig,
) -> Result<CloudSyncStats, String> {
    db::cloud_sync::sync_with_turso(&db, config).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database = Database::init(&app_data_dir)?;
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_recipes,
            get_recipe_by_id,
            save_recipe,
            delete_recipe,
            scrape_recipe_url,
            import_recipe_with_ai,
            import_recipe_from_social,
            export_database_json,
            import_database_json,
            save_recipe_image,
            get_recipe_image_data_url,
            export_database_zip,
            import_database_zip,
            get_shopping_items,
            add_shopping_items,
            toggle_shopping_item,
            delete_shopping_item,
            clear_checked_shopping_items,
            get_meal_plans,
            add_meal_plan,
            delete_meal_plan,
            test_cloud_sync,
            sync_with_cloud,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
