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
  tags: string[];
  notes?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export type RecipeDraft = Omit<
  Recipe,
  "id" | "created_at" | "updated_at" | "deleted_at"
>;

export interface RecipeInput extends RecipeDraft {
  id?: string | null;
}

export interface RecipeSummary {
  id: string;
  title: string;
  description?: string | null;
  image_path?: string | null;
  servings: number;
  prep_time_min?: number | null;
  cook_time_min?: number | null;
  tags: string[];
  updated_at: string;
}

export type TagKind = "category" | "tag" | "tool";

export interface Tag {
  id: string;
  name: string;
  kind: TagKind;
  updated_at: string;
  deleted_at?: string | null;
}

export type AiProvider = "gemini" | "openai";

export interface AiImportPayload {
  text?: string | null;
  image_base64?: string | null;
  mime_type?: string | null;
  api_key: string;
  provider: AiProvider;
  model?: string | null;
}

export interface SocialImportPayload {
  url: string;
  extractor_url: string;
  extractor_token?: string | null;
  api_key: string;
  provider: AiProvider;
  model?: string | null;
}

export interface MergeStats {
  recipes_inserted: number;
  recipes_updated: number;
  recipes_skipped: number;
  tags_inserted: number;
  tags_updated: number;
  tags_skipped: number;
}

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

export interface ShoppingItemInput {
  name: string;
  quantity?: number | null;
  unit?: string | null;
  tag?: string | null;
  recipe_id?: string | null;
}

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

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

export interface MealPlanInput {
  plan_date: string;
  meal_slot: MealSlot;
  recipe_id: string;
  servings?: number | null;
  notes?: string | null;
}

export interface CloudSyncConfig {
  turso_url: string;
  auth_token: string;
}

export interface CloudSyncStats {
  pushed: number;
  pulled: number;
  recipes_pushed: number;
  recipes_pulled: number;
  tags_pushed: number;
  tags_pulled: number;
  shopping_pushed: number;
  shopping_pulled: number;
  planner_pushed: number;
  planner_pulled: number;
  synced_at: string;
}
