import { useEffect, useState } from "react";
import {
  ChefHat,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from "lucide-react";
import { getRecipes } from "../lib/tauri";
import type { RecipeSummary } from "../lib/types";
import { RecipeCard } from "../components/RecipeCard";

interface HomeProps {
  refreshKey: number;
  onSelectRecipe: (id: string) => void;
  onCreateRecipe: () => void;
}

export function Home({
  refreshKey,
  onSelectRecipe,
  onCreateRecipe,
}: HomeProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    getRecipes()
      .then((all) => {
        if (cancelled) return;
        const tagSet = new Set<string>();
        for (const item of all) {
          for (const t of item.tags) {
            tagSet.add(t);
          }
        }
        const sorted = Array.from(tagSet).sort((a, b) =>
          a.localeCompare(b, "es", { sensitivity: "base" }),
        );
        setAllTags(sorted);
        if (selectedTag && !sorted.includes(selectedTag)) {
          setSelectedTag(null);
        }
      })
      .catch(() => {
        // Handled by main recipe query below
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    getRecipes(debouncedQuery || undefined, selectedTag || undefined)
      .then((data) => {
        if (!cancelled) {
          setRecipes(data);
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
  }, [debouncedQuery, selectedTag, refreshKey]);

  const hasFilters = Boolean(debouncedQuery || selectedTag);

  return (
    <div className="min-h-dvh pb-28 md:pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 pb-3 pt-3 md:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <ChefHat className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-stone-900">
                  Vittlo
                </h1>
                <p className="text-xs text-stone-500">
                  {recipes.length}{" "}
                  {recipes.length === 1 ? "receta" : "recetas"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCreateRecipe}
                className="inline-flex h-11 items-center gap-1 rounded-xl bg-amber-600 px-3.5 text-sm font-semibold text-white shadow-xs active:scale-95 md:hidden"
              >
                <Plus className="h-4 w-4" />
                <span>Nueva</span>
              </button>

              <div className="flex items-center gap-1 rounded-xl border border-stone-200 bg-white p-1">
                <button
                  type="button"
                  aria-label="Vista en lista"
                  onClick={() => setLayout("list")}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                    layout === "list"
                      ? "bg-amber-600 text-white"
                      : "text-stone-500 hover:bg-stone-100"
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Vista en cuadrícula"
                  onClick={() => setLayout("grid")}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                    layout === "grid"
                      ? "bg-amber-600 text-white"
                      : "text-stone-500 hover:bg-stone-100"
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar receta o ingrediente..."
              className="h-12 w-full rounded-xl border border-stone-200 bg-white pl-10 pr-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
            {query && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {allTags.length > 0 && (
            <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-medium transition active:scale-95 ${
                  selectedTag === null
                    ? "bg-stone-900 text-white"
                    : "border border-stone-200 bg-white text-stone-700"
                }`}
              >
                Todas
              </button>
              {allTags.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(active ? null : tag)}
                    className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-medium transition active:scale-95 ${
                      active
                        ? "bg-amber-600 text-white"
                        : "border border-stone-200 bg-white text-stone-700"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 md:px-6 md:pt-6 lg:px-8">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            Error al cargar recetas: {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl border border-stone-200 bg-white p-4"
              />
            ))}
          </div>
        ) : recipes.length === 0 ? (
          <div className="mt-10 flex flex-col items-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <ChefHat className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-stone-900">
              {hasFilters ? "Sin resultados" : "Tu recetario está vacío"}
            </h2>
            <p className="mt-1 max-w-xs text-sm text-stone-500">
              {hasFilters
                ? "Prueba con otra búsqueda o quita el filtro de etiqueta."
                : "Añade tu primera receta para empezar a cocinar sin conexión."}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSelectedTag(null);
                }}
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 text-sm font-medium text-stone-800 active:scale-95"
              >
                Limpiar filtros
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateRecipe}
                className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-semibold text-white shadow-xs active:scale-95"
              >
                <Plus className="h-4 w-4" />
                Crear receta
              </button>
            )}
          </div>
        ) : (
          <div
            className={
              layout === "grid"
                ? "grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4"
                : "grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4"
            }
          >
            {recipes.map((recipe) => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                layout={layout}
                onClick={onSelectRecipe}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
