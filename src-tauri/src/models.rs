use serde::{Deserialize, Serialize};

fn default_servings() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Ingredient {
    pub name: String,
    pub quantity: Option<f64>,
    pub unit: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Step {
    pub order: u32,
    pub instruction: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Recipe {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub image_path: Option<String>,
    pub source_url: Option<String>,
    #[serde(default = "default_servings")]
    pub servings: f64,
    pub prep_time_min: Option<i32>,
    pub cook_time_min: Option<i32>,
    pub ingredients: Vec<Ingredient>,
    pub steps: Vec<Step>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RecipeDraft {
    pub title: String,
    pub description: Option<String>,
    pub image_path: Option<String>,
    pub source_url: Option<String>,
    #[serde(default = "default_servings")]
    pub servings: f64,
    pub prep_time_min: Option<i32>,
    pub cook_time_min: Option<i32>,
    pub ingredients: Vec<Ingredient>,
    pub steps: Vec<Step>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RecipeInput {
    pub id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub image_path: Option<String>,
    pub source_url: Option<String>,
    #[serde(default = "default_servings")]
    pub servings: f64,
    pub prep_time_min: Option<i32>,
    pub cook_time_min: Option<i32>,
    pub ingredients: Vec<Ingredient>,
    pub steps: Vec<Step>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RecipeSummary {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub image_path: Option<String>,
    pub servings: f64,
    pub prep_time_min: Option<i32>,
    pub cook_time_min: Option<i32>,
    pub tags: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum TagKind {
    Category,
    #[default]
    Tag,
    Tool,
}

impl TagKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Category => "category",
            Self::Tag => "tag",
            Self::Tool => "tool",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Tag {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub kind: TagKind,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum AiProvider {
    #[default]
    Gemini,
    Openai,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiImportPayload {
    pub text: Option<String>,
    pub image_base64: Option<String>,
    pub mime_type: Option<String>,
    pub api_key: String,
    #[serde(default)]
    pub provider: AiProvider,
    #[serde(default)]
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SocialImportPayload {
    pub url: String,
    pub extractor_url: String,
    pub extractor_token: Option<String>,
    pub api_key: String,
    #[serde(default)]
    pub provider: AiProvider,
    #[serde(default)]
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupPayload {
    pub schema_version: u32,
    pub exported_at: String,
    #[serde(default)]
    pub recipes: Vec<Recipe>,
    #[serde(default)]
    pub tags: Vec<Tag>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct MergeStats {
    pub recipes_inserted: usize,
    pub recipes_updated: usize,
    pub recipes_skipped: usize,
    pub tags_inserted: usize,
    pub tags_updated: usize,
    pub tags_skipped: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ShoppingItem {
    pub id: String,
    pub name: String,
    pub quantity: Option<f64>,
    pub unit: Option<String>,
    pub tag: String,
    pub checked: bool,
    pub recipe_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShoppingItemInput {
    pub name: String,
    pub quantity: Option<f64>,
    pub unit: Option<String>,
    pub tag: Option<String>,
    pub recipe_id: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum MealSlot {
    Breakfast,
    Lunch,
    Dinner,
    Snack,
}

impl MealSlot {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Breakfast => "breakfast",
            Self::Lunch => "lunch",
            Self::Dinner => "dinner",
            Self::Snack => "snack",
        }
    }

    pub fn from_db(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "breakfast" => Self::Breakfast,
            "dinner" => Self::Dinner,
            "snack" => Self::Snack,
            _ => Self::Lunch,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MealPlanEntry {
    pub id: String,
    pub plan_date: String,
    pub meal_slot: MealSlot,
    pub recipe_id: String,
    pub recipe_title: String,
    pub recipe_image_path: Option<String>,
    pub servings: f64,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MealPlanInput {
    pub plan_date: String,
    pub meal_slot: MealSlot,
    pub recipe_id: String,
    pub servings: Option<f64>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudSyncConfig {
    pub turso_url: String,
    pub auth_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct CloudSyncStats {
    pub pushed: usize,
    pub pulled: usize,
    pub recipes_pushed: usize,
    pub recipes_pulled: usize,
    pub tags_pushed: usize,
    pub tags_pulled: usize,
    pub shopping_pushed: usize,
    pub shopping_pulled: usize,
    pub planner_pushed: usize,
    pub planner_pulled: usize,
    pub synced_at: String,
}
