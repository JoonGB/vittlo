import { invoke } from "@tauri-apps/api/core";
import type {
  AiImportPayload,
  CloudSyncConfig,
  CloudSyncStats,
  MealPlanEntry,
  MealPlanInput,
  MergeStats,
  Recipe,
  RecipeDraft,
  RecipeInput,
  RecipeSummary,
  ShoppingItem,
  ShoppingItemInput,
  SocialImportPayload,
} from "./types";

export function getRecipes(
  query?: string,
  tag?: string,
  category?: string,
): Promise<RecipeSummary[]> {
  return invoke<RecipeSummary[]>("get_recipes", {
    query: query ?? null,
    tag: tag ?? null,
    category: category ?? null,
  });
}

export function getRecipeById(id: string): Promise<Recipe> {
  return invoke<Recipe>("get_recipe_by_id", { id });
}

export function saveRecipe(recipe: RecipeInput): Promise<Recipe> {
  return invoke<Recipe>("save_recipe", { recipe });
}

export function deleteRecipe(id: string): Promise<void> {
  return invoke<void>("delete_recipe", { id });
}

export function scrapeRecipeUrl(url: string): Promise<RecipeDraft> {
  return invoke<RecipeDraft>("scrape_recipe_url", { url });
}

export function importRecipeWithAi(
  payload: AiImportPayload,
): Promise<RecipeDraft> {
  return invoke<RecipeDraft>("import_recipe_with_ai", { payload });
}

export function importRecipeFromSocial(
  payload: SocialImportPayload,
): Promise<RecipeDraft> {
  return invoke<RecipeDraft>("import_recipe_from_social", { payload });
}

export function exportDatabaseJson(): Promise<string> {
  return invoke<string>("export_database_json");
}

export function importDatabaseJson(jsonContent: string): Promise<MergeStats> {
  return invoke<MergeStats>("import_database_json", { jsonContent });
}

export function saveRecipeImage(imageBase64: string): Promise<string> {
  return invoke<string>("save_recipe_image", { imageBase64 });
}

export function getRecipeImageDataUrl(
  imagePath: string,
): Promise<string | null> {
  return invoke<string | null>("get_recipe_image_data_url", { imagePath });
}

export function exportDatabaseZip(): Promise<string> {
  return invoke<string>("export_database_zip");
}

export function importDatabaseZip(zipBase64: string): Promise<MergeStats> {
  return invoke<MergeStats>("import_database_zip", { zipBase64 });
}

export function getShoppingItems(): Promise<ShoppingItem[]> {
  return invoke<ShoppingItem[]>("get_shopping_items");
}

export function addShoppingItems(
  items: ShoppingItemInput[],
): Promise<ShoppingItem[]> {
  return invoke<ShoppingItem[]>("add_shopping_items", { items });
}

export function toggleShoppingItem(
  id: string,
  checked: boolean,
): Promise<ShoppingItem> {
  return invoke<ShoppingItem>("toggle_shopping_item", { id, checked });
}

export function deleteShoppingItem(id: string): Promise<void> {
  return invoke<void>("delete_shopping_item", { id });
}

export function clearCheckedShoppingItems(): Promise<number> {
  return invoke<number>("clear_checked_shopping_items");
}

export function getMealPlans(
  startDate: string,
  endDate: string,
): Promise<MealPlanEntry[]> {
  return invoke<MealPlanEntry[]>("get_meal_plans", { startDate, endDate });
}

export function addMealPlan(input: MealPlanInput): Promise<MealPlanEntry> {
  return invoke<MealPlanEntry>("add_meal_plan", { input });
}

export function deleteMealPlan(id: string): Promise<void> {
  return invoke<void>("delete_meal_plan", { id });
}

export function testCloudSync(config: CloudSyncConfig): Promise<string> {
  return invoke<string>("test_cloud_sync", { config });
}

export function syncWithCloud(
  config: CloudSyncConfig,
): Promise<CloudSyncStats> {
  return invoke<CloudSyncStats>("sync_with_cloud", { config });
}
