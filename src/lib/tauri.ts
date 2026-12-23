import { invoke } from "@tauri-apps/api/core";
import type {
  AiImportPayload,
  MergeStats,
  Recipe,
  RecipeDraft,
  RecipeInput,
  RecipeSummary,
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

export function exportDatabaseJson(): Promise<string> {
  return invoke<string>("export_database_json");
}

export function importDatabaseJson(jsonContent: string): Promise<MergeStats> {
  return invoke<MergeStats>("import_database_json", { jsonContent });
}
