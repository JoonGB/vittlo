import { Clock, Users } from "lucide-react";
import type { RecipeSummary } from "../lib/types";
import { useRecipeImage } from "../lib/useRecipeImage";

interface RecipeCardProps {
  recipe: RecipeSummary;
  layout: "list" | "grid";
  onClick: (id: string) => void;
}

function getTotalTime(prep?: number | null, cook?: number | null): number | null {
  const total = (prep ?? 0) + (cook ?? 0);
  return total > 0 ? total : null;
}

export function RecipeCard({ recipe, layout, onClick }: RecipeCardProps) {
  const imageSrc = useRecipeImage(recipe.image_path);
  const totalTime = getTotalTime(recipe.prep_time_min, recipe.cook_time_min);
  const visibleTags = recipe.tags.slice(0, layout === "grid" ? 2 : 4);
  const extraTags = recipe.tags.length - visibleTags.length;

  return (
    <button
      type="button"
      onClick={() => onClick(recipe.id)}
      className="flex w-full flex-col justify-between overflow-hidden rounded-2xl border border-stone-200 bg-white text-left shadow-xs transition active:scale-[0.98] active:bg-stone-50"
    >
      {imageSrc && (
        <div
          className={`w-full overflow-hidden bg-stone-100 ${
            layout === "grid" ? "h-28" : "h-40"
          }`}
        >
          <img
            src={imageSrc}
            alt={recipe.title}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h2
            className={`font-semibold text-stone-900 ${
              layout === "grid" ? "line-clamp-2 text-base" : "text-lg"
            }`}
          >
            {recipe.title}
          </h2>
          {recipe.description && (
            <p className="mt-1 line-clamp-2 text-sm text-stone-600">
              {recipe.description}
            </p>
          )}
        </div>

        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-amber-600" />
              {recipe.servings} {recipe.servings === 1 ? "ración" : "raciones"}
            </span>
            {totalTime !== null && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-amber-600" />
                {totalTime} min
              </span>
            )}
          </div>

          {visibleTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {visibleTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"
                >
                  {tag}
                </span>
              ))}
              {extraTags > 0 && (
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600">
                  +{extraTags}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </button>
  );
}
