import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  addMealPlan,
  deleteMealPlan,
  getMealPlans,
  getRecipes,
} from "../lib/tauri";
import type { MealPlanEntry, MealSlot, RecipeSummary } from "../lib/types";

interface MealPlannerProps {
  onSelectRecipe: (recipeId: string) => void;
  onCreateRecipe: () => void;
}

const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];

const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: "Desayuno",
  lunch: "Comida",
  dinner: "Cena",
  snack: "Merienda",
};

const SLOT_BADGE_CLASS: Record<MealSlot, string> = {
  breakfast: "bg-sky-50 text-sky-800",
  lunch: "bg-amber-50 text-amber-800",
  dinner: "bg-indigo-50 text-indigo-800",
  snack: "bg-emerald-50 text-emerald-800",
};

const DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DAY_FULL = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
const MONTH_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondayOfWeek(base: Date, weekOffset: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday + weekOffset * 7);
  return d;
}

function buildWeekDays(monday: Date) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + i,
    );
    return {
      iso: toIsoDate(date),
      shortName: DAY_SHORT[i],
      fullName: DAY_FULL[i],
      dayNumber: date.getDate(),
      monthShort: MONTH_SHORT[date.getMonth()],
    };
  });
}

export function MealPlanner({
  onSelectRecipe,
  onCreateRecipe,
}: MealPlannerProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [entries, setEntries] = useState<MealPlanEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pickerDate, setPickerDate] = useState<string | null>(null);
  const [pickerSlot, setPickerSlot] = useState<MealSlot>("lunch");
  const [recipeQuery, setRecipeQuery] = useState("");
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [pickerServings, setPickerServings] = useState("2");
  const [saving, setSaving] = useState(false);

  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(new Date(), weekOffset);
    return buildWeekDays(monday);
  }, [weekOffset]);

  const startIso = weekDays[0].iso;
  const endIso = weekDays[6].iso;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getMealPlans(startIso, endIso)
      .then((data) => {
        if (!cancelled) {
          setEntries(data);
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
  }, [startIso, endIso]);

  useEffect(() => {
    if (!pickerDate) return;
    let cancelled = false;
    getRecipes()
      .then((list) => {
        if (!cancelled) {
          setRecipes(list);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pickerDate]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, MealPlanEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.plan_date) ?? [];
      list.push(entry);
      map.set(entry.plan_date, list);
    }
    return map;
  }, [entries]);

  const filteredRecipes = useMemo(() => {
    const q = recipeQuery.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [recipes, recipeQuery]);

  function openPicker(dateIso: string, slot: MealSlot = "lunch") {
    setPickerDate(dateIso);
    setPickerSlot(slot);
    setRecipeQuery("");
    setSelectedRecipeId(null);
    setPickerServings("2");
    setError(null);
  }

  function handleSelectPickerRecipe(recipe: RecipeSummary) {
    setSelectedRecipeId(recipe.id);
    setPickerServings(String(recipe.servings > 0 ? recipe.servings : 1));
  }

  async function handleAssignSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pickerDate || !selectedRecipeId) return;

    const parsedServings = Number.parseFloat(
      pickerServings.trim().replace(",", "."),
    );
    setSaving(true);
    setError(null);
    try {
      const created = await addMealPlan({
        plan_date: pickerDate,
        meal_slot: pickerSlot,
        recipe_id: selectedRecipeId,
        servings:
          Number.isFinite(parsedServings) && parsedServings > 0
            ? parsedServings
            : null,
        notes: null,
      });
      setEntries((prev) => [...prev, created]);
      setPickerDate(null);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    setError(null);
    try {
      await deleteMealPlan(id);
      setEntries((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(String(err));
    }
  }

  const weekRangeLabel = `${weekDays[0].dayNumber} ${weekDays[0].monthShort} – ${weekDays[6].dayNumber} ${weekDays[6].monthShort}`;
  const pickerDayMeta = weekDays.find((d) => d.iso === pickerDate);

  return (
    <div className="min-h-dvh pb-28 md:pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 pb-3 pt-3.5 md:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-stone-900">
                  Planificador
                </h1>
                <p className="text-xs text-stone-500">{weekRangeLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {weekOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => setWeekOffset(0)}
                  className="mr-1 min-h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-amber-700 active:scale-95"
                >
                  Hoy
                </button>
              )}
              <button
                type="button"
                aria-label="Semana anterior"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Semana siguiente"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 active:scale-95"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-7 gap-1">
            {weekDays.map((day) => {
              const isToday = day.iso === todayIso;
              const count = entriesByDate.get(day.iso)?.length ?? 0;
              return (
                <a
                  key={day.iso}
                  href={`#day-${day.iso}`}
                  className={`flex flex-col items-center rounded-xl py-1.5 text-center transition ${
                    isToday
                      ? "bg-amber-600 text-white"
                      : "bg-white text-stone-700 ring-1 ring-stone-200"
                  }`}
                >
                  <span className="text-[10px] font-medium uppercase opacity-80">
                    {day.shortName}
                  </span>
                  <span className="text-sm font-bold">{day.dayNumber}</span>
                  <span
                    className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                      count > 0
                        ? isToday
                          ? "bg-white"
                          : "bg-amber-500"
                        : "bg-transparent"
                    }`}
                  />
                </a>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-3.5 px-4 pt-4 md:px-6 md:pt-6 lg:px-8">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-2xl border border-stone-200 bg-white"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {weekDays.map((day) => {
            const isToday = day.iso === todayIso;
            const dayEntries = (entriesByDate.get(day.iso) ?? []).sort(
              (a, b) =>
                SLOT_ORDER.indexOf(a.meal_slot) -
                SLOT_ORDER.indexOf(b.meal_slot),
            );

            return (
              <section
                id={`day-${day.iso}`}
                key={day.iso}
                className={`scroll-mt-40 overflow-hidden rounded-2xl border bg-white shadow-xs ${
                  isToday ? "border-amber-400 ring-1 ring-amber-200" : "border-stone-200"
                }`}
              >
                <div
                  className={`flex items-center justify-between border-b px-4 py-2.5 ${
                    isToday
                      ? "border-amber-100 bg-amber-50/70"
                      : "border-stone-100 bg-stone-50/70"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-stone-900">
                      {day.fullName} {day.dayNumber} {day.monthShort}
                    </h2>
                    {isToday && (
                      <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        Hoy
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openPicker(day.iso)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Asignar</span>
                  </button>
                </div>

                {dayEntries.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-stone-400">
                    Sin comidas planificadas
                  </p>
                ) : (
                  <ul className="divide-y divide-stone-100">
                    {dayEntries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center gap-2 pr-2"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectRecipe(entry.recipe_id)}
                          className="flex min-h-14 flex-1 items-center gap-3 px-4 py-2.5 text-left transition active:bg-stone-50"
                        >
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${SLOT_BADGE_CLASS[entry.meal_slot]}`}
                          >
                            {SLOT_LABELS[entry.meal_slot]}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-stone-900">
                              {entry.recipe_title}
                            </p>
                            <p className="inline-flex items-center gap-1 text-xs text-stone-500">
                              <Users className="h-3 w-3 text-amber-600" />
                              {entry.servings}{" "}
                              {entry.servings === 1 ? "ración" : "raciones"}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          aria-label={`Quitar ${entry.recipe_title}`}
                          onClick={() => handleDeleteEntry(entry.id)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          </div>
        )}
      </main>

      {pickerDate && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 sm:items-center">
          <form
            onSubmit={handleAssignSubmit}
            className="safe-bottom flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-stone-900">
                  Planificar comida
                </h2>
                {pickerDayMeta && (
                  <p className="text-xs text-stone-500">
                    {pickerDayMeta.fullName} {pickerDayMeta.dayNumber}{" "}
                    {pickerDayMeta.monthShort}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setPickerDate(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-1.5">
              {SLOT_ORDER.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setPickerSlot(slot)}
                  className={`min-h-10 rounded-xl text-xs font-semibold transition active:scale-95 ${
                    pickerSlot === slot
                      ? "bg-amber-600 text-white"
                      : "bg-stone-100 text-stone-700"
                  }`}
                >
                  {SLOT_LABELS[slot]}
                </button>
              ))}
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={recipeQuery}
                onChange={(e) => setRecipeQuery(e.target.value)}
                placeholder="Buscar receta..."
                className="h-11 w-full rounded-xl border border-stone-200 bg-stone-50 pl-9 pr-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="mt-3 min-h-0 flex-1 overflow-y-auto rounded-2xl border border-stone-200">
              {recipes.length === 0 ? (
                <div className="p-5 text-center">
                  <p className="text-sm text-stone-600">
                    Aún no tienes recetas guardadas.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerDate(null);
                      onCreateRecipe();
                    }}
                    className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-amber-600 px-4 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Crear primera receta
                  </button>
                </div>
              ) : filteredRecipes.length === 0 ? (
                <p className="p-4 text-center text-sm text-stone-500">
                  Sin recetas que coincidan.
                </p>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {filteredRecipes.map((recipe) => {
                    const selected = selectedRecipeId === recipe.id;
                    return (
                      <li key={recipe.id}>
                        <button
                          type="button"
                          onClick={() => handleSelectPickerRecipe(recipe)}
                          className={`flex min-h-12 w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm transition ${
                            selected
                              ? "bg-amber-50 font-semibold text-amber-900"
                              : "text-stone-800 hover:bg-stone-50"
                          }`}
                        >
                          <span className="truncate">{recipe.title}</span>
                          <span className="shrink-0 text-xs text-stone-500">
                            {recipe.servings} rac.
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="mt-3 flex items-center gap-3">
              <label
                htmlFor="planner-servings"
                className="text-xs font-semibold uppercase tracking-wide text-stone-500"
              >
                Raciones
              </label>
              <input
                id="planner-servings"
                type="number"
                inputMode="decimal"
                step="any"
                min="0.5"
                value={pickerServings}
                onChange={(e) => setPickerServings(e.target.value)}
                className="h-10 w-24 rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving || !selectedRecipeId}
              className="mt-4 min-h-12 w-full rounded-xl bg-amber-600 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? "Guardando..." : "Asignar al menú"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
