import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Users,
} from "lucide-react";
import { deleteRecipe, getRecipeById } from "../lib/tauri";
import type { Recipe } from "../lib/types";

interface RecipeDetailProps {
  recipeId: string;
  onBack: () => void;
  onEdit: (recipe: Recipe) => void;
  onDeleted: () => void;
}

function formatQuantity(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toString().replace(/\.?0+$/, "");
}

export function RecipeDetail({
  recipeId,
  onBack,
  onEdit,
  onDeleted,
}: RecipeDetailProps) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentServings, setCurrentServings] = useState(1);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(
    () => new Set(),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCheckedIngredients(new Set());
    setConfirmDelete(false);

    getRecipeById(recipeId)
      .then((data) => {
        if (!cancelled) {
          setRecipe(data);
          setCurrentServings(data.servings > 0 ? data.servings : 1);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(String(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [recipeId]);

  function toggleIngredient(index: number) {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  function adjustServings(delta: number) {
    setCurrentServings((prev) => {
      const next = Math.round((prev + delta) * 2) / 2;
      return Math.max(0.5, next);
    });
  }

  function applyMultiplier(factor: number) {
    if (!recipe) return;
    const base = recipe.servings > 0 ? recipe.servings : 1;
    const next = Math.round(base * factor * 100) / 100;
    setCurrentServings(Math.max(0.5, next));
  }

  async function handleDelete() {
    if (!recipe) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteRecipe(recipe.id);
      onDeleted();
    } catch (err) {
      setError(String(err));
      setDeleting(false);
    }
  }

  const baseServings = recipe && recipe.servings > 0 ? recipe.servings : 1;
  const scaleFactor = currentServings / baseServings;
  const isScaled = Math.abs(currentServings - baseServings) > 0.001;

  return (
    <div className="safe-bottom min-h-dvh pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-stone-700 hover:bg-stone-200/70 active:scale-95"
          >
            <ArrowLeft className="h-5 w-5" />
            <span>Volver</span>
          </button>

          {recipe && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onEdit(recipe)}
                aria-label="Editar receta"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-sm font-medium text-stone-800 active:scale-95"
              >
                <Pencil className="h-4 w-4" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Eliminar receta"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 active:scale-95"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pt-5">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-10 w-3/4 animate-pulse rounded-xl bg-stone-200" />
            <div className="h-24 animate-pulse rounded-2xl bg-white" />
            <div className="h-48 animate-pulse rounded-2xl bg-white" />
          </div>
        ) : !recipe ? (
          <p className="text-sm text-stone-600">No se encontró la receta.</p>
        ) : (
          <div className="space-y-6">
            <section>
              <h1 className="text-2xl font-bold tracking-tight text-stone-900">
                {recipe.title}
              </h1>
              {recipe.description && (
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  {recipe.description}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2 text-xs text-stone-600">
                {recipe.prep_time_min != null && recipe.prep_time_min > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 ring-1 ring-stone-200">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    Prep: {recipe.prep_time_min} min
                  </span>
                )}
                {recipe.cook_time_min != null && recipe.cook_time_min > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 ring-1 ring-stone-200">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    Cocción: {recipe.cook_time_min} min
                  </span>
                )}
                {recipe.source_url && (
                  <a
                    href={recipe.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-amber-700 ring-1 ring-stone-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Fuente
                  </a>
                )}
              </div>

              {recipe.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {recipe.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-amber-600" />
                  <span className="text-sm font-semibold text-stone-900">
                    Raciones
                  </span>
                  {isScaled && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                      ×{formatQuantity(scaleFactor)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Reducir raciones"
                    onClick={() => adjustServings(-1)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-800 active:scale-95"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-10 text-center text-base font-bold text-stone-900">
                    {formatQuantity(currentServings)}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar raciones"
                    onClick={() => adjustServings(1)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-800 active:scale-95"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {[0.5, 1, 2, 3].map((factor) => {
                  const active = Math.abs(scaleFactor - factor) < 0.01;
                  return (
                    <button
                      key={factor}
                      type="button"
                      onClick={() => applyMultiplier(factor)}
                      className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition active:scale-95 ${
                        active
                          ? "bg-amber-600 text-white"
                          : "bg-stone-100 text-stone-700"
                      }`}
                    >
                      {factor === 0.5 ? "½×" : `${factor}×`}
                    </button>
                  );
                })}
                {isScaled && (
                  <button
                    type="button"
                    onClick={() => setCurrentServings(baseServings)}
                    className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-stone-600 hover:bg-stone-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restablecer
                  </button>
                )}
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-stone-900">
                  Ingredientes
                </h2>
                {checkedIngredients.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setCheckedIngredients(new Set())}
                    className="text-xs font-medium text-amber-700"
                  >
                    Desmarcar ({checkedIngredients.size})
                  </button>
                )}
              </div>

              {recipe.ingredients.length === 0 ? (
                <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500">
                  Sin ingredientes registrados.
                </p>
              ) : (
                <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white">
                  {recipe.ingredients.map((item, idx) => {
                    const checked = checkedIngredients.has(idx);
                    const scaledQty =
                      item.quantity !== null
                        ? formatQuantity(item.quantity * scaleFactor)
                        : null;

                    return (
                      <li key={`${item.name}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => toggleIngredient(idx)}
                          className="flex min-h-13 w-full items-center gap-3 px-4 py-3 text-left transition active:bg-stone-50"
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                              checked
                                ? "border-amber-600 bg-amber-600 text-white"
                                : "border-stone-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="h-4 w-4" />}
                          </span>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm ${
                                checked
                                  ? "text-stone-400 line-through"
                                  : "text-stone-900"
                              }`}
                            >
                              {scaledQty && (
                                <span className="font-semibold">
                                  {scaledQty}
                                  {item.unit ? ` ${item.unit}` : ""}{" "}
                                </span>
                              )}
                              {!scaledQty && item.unit && (
                                <span className="font-semibold">
                                  {item.unit}{" "}
                                </span>
                              )}
                              <span>{item.name}</span>
                            </p>
                            {item.note && (
                              <p className="mt-0.5 text-xs text-stone-500">
                                {item.note}
                              </p>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section>
              <h2 className="mb-3 text-lg font-semibold text-stone-900">
                Preparación
              </h2>
              {recipe.steps.length === 0 ? (
                <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500">
                  Sin pasos registrados.
                </p>
              ) : (
                <ol className="space-y-3">
                  {[...recipe.steps]
                    .sort((a, b) => a.order - b.order)
                    .map((step, idx) => (
                      <li
                        key={`${step.order}-${idx}`}
                        className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-4"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
                          {idx + 1}
                        </span>
                        <p className="text-sm leading-relaxed text-stone-800">
                          {step.instruction}
                        </p>
                      </li>
                    ))}
                </ol>
              )}
            </section>

            {recipe.notes && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <h2 className="text-sm font-semibold text-amber-900">Notas</h2>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-amber-950/90">
                  {recipe.notes}
                </p>
              </section>
            )}
          </div>
        )}
      </main>

      {confirmDelete && recipe && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="safe-bottom w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-stone-900">
              ¿Eliminar receta?
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Se ocultará &ldquo;{recipe.title}&rdquo; de tu recetario.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="min-h-12 rounded-xl border border-stone-200 bg-white text-sm font-medium text-stone-800 active:scale-95"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="min-h-12 rounded-xl bg-red-600 text-sm font-semibold text-white active:scale-95 disabled:opacity-60"
              >
                {deleting ? "Eliminando..." : "Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
