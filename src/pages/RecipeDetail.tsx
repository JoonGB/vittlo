import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Flame,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingCart,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import { addShoppingItems, deleteRecipe, getRecipeById } from "../lib/tauri";
import { useRecipeImage } from "../lib/useRecipeImage";
import { useWakeLock } from "../lib/useWakeLock";
import type { Recipe } from "../lib/types";

interface RecipeDetailProps {
  recipeId: string;
  onBack: () => void;
  onEdit: (recipe: Recipe) => void;
  onDeleted: () => void;
  onOpenShoppingList: () => void;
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
  onOpenShoppingList,
}: RecipeDetailProps) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentServings, setCurrentServings] = useState(1);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(
    () => new Set(),
  );
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(
    () => new Set(),
  );
  const [cookingMode, setCookingMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [addingToShopping, setAddingToShopping] = useState(false);
  const [shoppingNotice, setShoppingNotice] = useState<string | null>(null);

  const wakeLockStatus = useWakeLock(cookingMode);
  const imageSrc = useRecipeImage(recipe?.image_path);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCheckedIngredients(new Set());
    setCompletedSteps(new Set());
    setConfirmDelete(false);
    setShoppingNotice(null);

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

  function toggleStep(index: number) {
    setCompletedSteps((prev) => {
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

  async function handleAddToShopping() {
    if (!recipe || recipe.ingredients.length === 0) return;

    const unchecked = recipe.ingredients.filter(
      (_, idx) => !checkedIngredients.has(idx),
    );
    const toAdd = unchecked.length > 0 ? unchecked : recipe.ingredients;
    const groupTag = recipe.tags[0]?.trim() || "General";

    setAddingToShopping(true);
    setError(null);
    setShoppingNotice(null);
    try {
      await addShoppingItems(
        toAdd.map((item) => ({
          name: item.name,
          quantity:
            item.quantity != null
              ? Math.round(item.quantity * scaleFactor * 100) / 100
              : null,
          unit: item.unit,
          tag: groupTag,
          recipe_id: recipe.id,
        })),
      );
      setShoppingNotice(
        `${toAdd.length} ${toAdd.length === 1 ? "ingrediente añadido" : "ingredientes añadidos"} (${groupTag}).`,
      );
    } catch (err) {
      setError(String(err));
    } finally {
      setAddingToShopping(false);
    }
  }

  const baseServings = recipe && recipe.servings > 0 ? recipe.servings : 1;
  const scaleFactor = currentServings / baseServings;
  const isScaled = Math.abs(currentServings - baseServings) > 0.001;

  return (
    <div
      className={`safe-bottom min-h-dvh pb-12 transition-colors ${
        cookingMode ? "bg-amber-50/40" : "bg-stone-50"
      }`}
    >
      <header
        className={`safe-top sticky top-0 z-20 border-b backdrop-blur ${
          cookingMode
            ? "border-amber-200 bg-amber-50/95"
            : "border-stone-200 bg-stone-50/95"
        }`}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3 md:px-6 lg:px-8">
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
                aria-pressed={cookingMode}
                onClick={() => setCookingMode((prev) => !prev)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition active:scale-95 ${
                  cookingMode
                    ? "bg-amber-600 text-white shadow-xs"
                    : "border border-amber-300 bg-amber-50 text-amber-800"
                }`}
              >
                <Flame className="h-4 w-4" />
                <span>{cookingMode ? "Salir cocina" : "Modo cocina"}</span>
              </button>

              {!cookingMode && (
                <>
                  <button
                    type="button"
                    onClick={() => onEdit(recipe)}
                    aria-label="Editar receta"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-800 active:scale-95"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Eliminar receta"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 active:scale-95"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {cookingMode && (
          <div className="border-t border-amber-200/80 bg-amber-100/70">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2 text-xs font-medium text-amber-950 md:px-6 lg:px-8">
              <span className="inline-flex items-center gap-1.5">
                <Sun className="h-4 w-4 text-amber-700" />
                {wakeLockStatus === "active"
                  ? "Modo cocina activo · Pantalla encendida"
                  : wakeLockStatus === "unsupported"
                    ? "Modo cocina activo · Texto grande (Wake Lock no disponible)"
                    : "Modo cocina activo · Texto grande"}
              </span>
              {completedSteps.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCompletedSteps(new Set())}
                  className="underline decoration-amber-700/60"
                >
                  Reiniciar pasos
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5 md:px-6 md:pt-6 lg:px-8">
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
          <div className={cookingMode ? "space-y-7" : "space-y-6"}>
            {!cookingMode && imageSrc && (
              <div className="overflow-hidden rounded-3xl border border-stone-200 bg-stone-100 shadow-xs">
                <img
                  src={imageSrc}
                  alt={recipe.title}
                  className="max-h-72 w-full object-cover"
                />
              </div>
            )}

            <section>
              <h1
                className={`font-bold tracking-tight text-stone-950 ${
                  cookingMode ? "text-3xl leading-tight" : "text-2xl"
                }`}
              >
                {recipe.title}
              </h1>
              {recipe.description && (
                <p
                  className={`mt-2 leading-relaxed text-stone-600 ${
                    cookingMode ? "text-base" : "text-sm"
                  }`}
                >
                  {recipe.description}
                </p>
              )}

              <div
                className={`mt-3 flex flex-wrap gap-2 text-stone-600 ${
                  cookingMode ? "text-sm" : "text-xs"
                }`}
              >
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
                {!cookingMode && recipe.source_url && (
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

              {!cookingMode && recipe.tags.length > 0 && (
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

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
              <div className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
            <section className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users
                    className={
                      cookingMode
                        ? "h-5 w-5 text-amber-600"
                        : "h-4 w-4 text-amber-600"
                    }
                  />
                  <span
                    className={`font-semibold text-stone-900 ${
                      cookingMode ? "text-base" : "text-sm"
                    }`}
                  >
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
                    className={`flex items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-800 active:scale-95 ${
                      cookingMode ? "h-12 w-12" : "h-11 w-11"
                    }`}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span
                    className={`min-w-10 text-center font-bold text-stone-900 ${
                      cookingMode ? "text-xl" : "text-base"
                    }`}
                  >
                    {formatQuantity(currentServings)}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar raciones"
                    onClick={() => adjustServings(1)}
                    className={`flex items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-800 active:scale-95 ${
                      cookingMode ? "h-12 w-12" : "h-11 w-11"
                    }`}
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
                      className={`rounded-lg font-semibold transition active:scale-95 ${
                        cookingMode
                          ? "min-h-11 px-4 text-sm"
                          : "min-h-9 px-3 text-xs"
                      } ${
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
                    className={`ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 font-medium text-stone-600 hover:bg-stone-100 ${
                      cookingMode ? "min-h-11 text-sm" : "min-h-9 text-xs"
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restablecer
                  </button>
                )}
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2
                  className={`font-semibold text-stone-950 ${
                    cookingMode ? "text-2xl" : "text-lg"
                  }`}
                >
                  Ingredientes
                </h2>
                {checkedIngredients.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setCheckedIngredients(new Set())}
                    className={`font-medium text-amber-700 ${
                      cookingMode ? "text-sm" : "text-xs"
                    }`}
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
                          className={`flex w-full items-center text-left transition active:bg-stone-50 ${
                            cookingMode
                              ? "min-h-16 gap-4 px-4 py-4"
                              : "min-h-13 gap-3 px-4 py-3"
                          }`}
                        >
                          <span
                            className={`flex shrink-0 items-center justify-center rounded-lg border transition ${
                              cookingMode ? "h-8 w-8" : "h-6 w-6"
                            } ${
                              checked
                                ? "border-amber-600 bg-amber-600 text-white"
                                : "border-stone-300 bg-white"
                            }`}
                          >
                            {checked && (
                              <Check
                                className={
                                  cookingMode ? "h-5 w-5" : "h-4 w-4"
                                }
                              />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`${
                                cookingMode
                                  ? "text-lg leading-snug"
                                  : "text-sm"
                              } ${
                                checked
                                  ? "text-stone-400 line-through"
                                  : "text-stone-950"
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
                              <p
                                className={`mt-0.5 text-stone-500 ${
                                  cookingMode ? "text-sm" : "text-xs"
                                }`}
                              >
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

              {!cookingMode && recipe.ingredients.length > 0 && (
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    disabled={addingToShopping}
                    onClick={handleAddToShopping}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900 transition active:scale-[0.98] disabled:opacity-60"
                  >
                    <ShoppingCart className="h-4 w-4 text-amber-700" />
                    <span>
                      {addingToShopping
                        ? "Añadiendo a la compra..."
                        : checkedIngredients.size > 0 &&
                            checkedIngredients.size < recipe.ingredients.length
                          ? `Añadir los ${recipe.ingredients.length - checkedIngredients.size} que faltan a la compra`
                          : "Añadir ingredientes a la compra"}
                    </span>
                  </button>

                  {shoppingNotice && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                      <span>{shoppingNotice}</span>
                      <button
                        type="button"
                        onClick={onOpenShoppingList}
                        className="shrink-0 font-semibold text-emerald-800 underline"
                      >
                        Ver lista
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
              </div>

              <div className="space-y-6 lg:col-span-7">
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2
                  className={`font-semibold text-stone-950 ${
                    cookingMode ? "text-2xl" : "text-lg"
                  }`}
                >
                  Preparación
                </h2>
                {cookingMode && recipe.steps.length > 0 && (
                  <span className="text-xs font-medium text-stone-500">
                    Toca un paso para marcarlo
                  </span>
                )}
              </div>

              {recipe.steps.length === 0 ? (
                <p className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-500">
                  Sin pasos registrados.
                </p>
              ) : (
                <ol className={cookingMode ? "space-y-4" : "space-y-3"}>
                  {[...recipe.steps]
                    .sort((a, b) => a.order - b.order)
                    .map((step, idx) => {
                      const done = cookingMode && completedSteps.has(idx);
                      if (cookingMode) {
                        return (
                          <li key={`${step.order}-${idx}`}>
                            <button
                              type="button"
                              onClick={() => toggleStep(idx)}
                              className={`flex w-full gap-4 rounded-2xl border p-5 text-left transition active:scale-[0.99] ${
                                done
                                  ? "border-stone-200 bg-stone-100/80 opacity-65"
                                  : "border-amber-200/80 bg-white shadow-xs"
                              }`}
                            >
                              <span
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold ${
                                  done
                                    ? "bg-emerald-600 text-white"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                {done ? (
                                  <Check className="h-5 w-5" />
                                ) : (
                                  idx + 1
                                )}
                              </span>
                              <p
                                className={`text-xl leading-relaxed ${
                                  done
                                    ? "text-stone-500 line-through"
                                    : "text-stone-950"
                                }`}
                              >
                                {step.instruction}
                              </p>
                            </button>
                          </li>
                        );
                      }

                      return (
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
                      );
                    })}
                </ol>
              )}
            </section>

            {recipe.notes && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                <h2
                  className={`font-semibold text-amber-900 ${
                    cookingMode ? "text-lg" : "text-sm"
                  }`}
                >
                  Notas
                </h2>
                <p
                  className={`mt-1 whitespace-pre-wrap leading-relaxed text-amber-950/90 ${
                    cookingMode ? "text-base" : "text-sm"
                  }`}
                >
                  {recipe.notes}
                </p>
              </section>
            )}
              </div>
            </div>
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
