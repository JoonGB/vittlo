import { invoke } from "@tauri-apps/api/core";
import type { Recipe, RecipeInput, RecipeSummary } from "./types";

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
