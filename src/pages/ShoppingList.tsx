import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  CheckCheck,
  Plus,
  ShoppingCart,
  Tag,
  Trash2,
} from "lucide-react";
import {
  addShoppingItems,
  clearCheckedShoppingItems,
  deleteShoppingItem,
  getShoppingItems,
  toggleShoppingItem,
} from "../lib/tauri";
import type { ShoppingItem } from "../lib/types";

const PRESET_TAGS = [
  "General",
  "Fruta y verdura",
  "Lácteos",
  "Carnes y pescados",
  "Despensa",
  "Panadería",
];

function formatQuantity(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toString().replace(/\.?0+$/, "");
}

function parseOptionalFloat(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function ShoppingList() {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [tag, setTag] = useState("General");
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getShoppingItems()
      .then((data) => {
        if (!cancelled) {
          setItems(data);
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
  }, []);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      set.add(item.tag);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, "es", { sensitivity: "base" }),
    );
  }, [items]);

  const suggestedTags = useMemo(() => {
    const set = new Set<string>(PRESET_TAGS);
    for (const t of allTags) {
      set.add(t);
    }
    return Array.from(set);
  }, [allTags]);

  const groupedItems = useMemo(() => {
    const visible = selectedTagFilter
      ? items.filter((item) => item.tag === selectedTagFilter)
      : items;

    const groups = new Map<string, ShoppingItem[]>();
    for (const item of visible) {
      const list = groups.get(item.tag) ?? [];
      list.push(item);
      groups.set(item.tag, list);
    }

    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b, "es", { sensitivity: "base" }))
      .map(([groupTag, groupList]) => ({
        tag: groupTag,
        items: [...groupList].sort((a, b) => {
          if (a.checked !== b.checked) return a.checked ? 1 : -1;
          return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
        }),
      }));
  }, [items, selectedTagFilter]);

  const pendingCount = items.filter((item) => !item.checked).length;
  const checkedCount = items.length - pendingCount;

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    setSubmitting(true);
    setError(null);
    try {
      const updated = await addShoppingItems([
        {
          name: cleanName,
          quantity: parseOptionalFloat(quantity),
          unit: unit.trim() || null,
          tag: tag.trim() || "General",
          recipe_id: null,
        },
      ]);
      setItems(updated);
      setName("");
      setQuantity("");
      setUnit("");
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(item: ShoppingItem) {
    setError(null);
    const nextChecked = !item.checked;
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id ? { ...row, checked: nextChecked } : row,
      ),
    );
    try {
      const updated = await toggleShoppingItem(item.id, nextChecked);
      setItems((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row)),
      );
    } catch (err) {
      setError(String(err));
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, checked: item.checked } : row,
        ),
      );
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deleteShoppingItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(String(err));
    }
  }

  async function handleClearChecked() {
    setError(null);
    try {
      await clearCheckedShoppingItems();
      setItems((prev) => prev.filter((item) => !item.checked));
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <div className="min-h-dvh pb-28 md:pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-5xl px-4 pb-3 pt-3.5 md:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-stone-900">
                  Lista de la compra
                </h1>
                <p className="text-xs text-stone-500">
                  {pendingCount}{" "}
                  {pendingCount === 1 ? "pendiente" : "pendientes"}
                  {checkedCount > 0 ? ` · ${checkedCount} comprados` : ""}
                </p>
              </div>
            </div>

            {checkedCount > 0 && (
              <button
                type="button"
                onClick={handleClearChecked}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 active:scale-95"
              >
                <CheckCheck className="h-4 w-4 text-emerald-600" />
                <span>Limpiar ({checkedCount})</span>
              </button>
            )}
          </div>

          {allTags.length > 1 && (
            <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedTagFilter(null)}
                className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-medium transition active:scale-95 ${
                  selectedTagFilter === null
                    ? "bg-stone-900 text-white"
                    : "border border-stone-200 bg-white text-stone-700"
                }`}
              >
                Todas
              </button>
              {allTags.map((groupTag) => {
                const active = selectedTagFilter === groupTag;
                return (
                  <button
                    key={groupTag}
                    type="button"
                    onClick={() =>
                      setSelectedTagFilter(active ? null : groupTag)
                    }
                    className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-medium transition active:scale-95 ${
                      active
                        ? "bg-amber-600 text-white"
                        : "border border-stone-200 bg-white text-stone-700"
                    }`}
                  >
                    {groupTag}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-4 md:px-6 md:pt-6 lg:px-8">
        <form
          onSubmit={handleAdd}
          className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Añadir producto (ej. Tomates)"
              className="h-11 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              aria-label="Añadir a la lista"
              className="inline-flex h-11 items-center gap-1 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white active:scale-95 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Añadir</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="Cant."
              className="h-10 rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Unidad"
              className="h-10 rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              list="shopping-tag-suggestions"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="Etiqueta"
              className="h-10 rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
            <datalist id="shopping-tag-suggestions">
              {suggestedTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
        </form>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-stone-200 bg-white"
              />
            ))}
          </div>
        ) : groupedItems.length === 0 ? (
          <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <ShoppingCart className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-stone-900">
              Lista vacía
            </h2>
            <p className="mt-1 max-w-xs text-sm text-stone-500">
              Añade productos manualmente o envía ingredientes directamente
              desde cualquier receta.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {groupedItems.map((group) => {
              const groupPending = group.items.filter((i) => !i.checked).length;
              return (
                <section
                  key={group.tag}
                  className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs"
                >
                  <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-amber-600" />
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-700">
                        {group.tag}
                      </h2>
                    </div>
                    <span className="text-xs font-medium text-stone-500">
                      {groupPending}/{group.items.length}
                    </span>
                  </div>

                  <ul className="divide-y divide-stone-100">
                    {group.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center gap-2 pr-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggle(item)}
                          className="flex min-h-13 flex-1 items-center gap-3 px-4 py-3 text-left transition active:bg-stone-50"
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                              item.checked
                                ? "border-amber-600 bg-amber-600 text-white"
                                : "border-stone-300 bg-white"
                            }`}
                          >
                            {item.checked && <Check className="h-4 w-4" />}
                          </span>
                          <span
                            className={`text-sm ${
                              item.checked
                                ? "text-stone-400 line-through"
                                : "text-stone-900"
                            }`}
                          >
                            {item.quantity != null && (
                              <span className="font-semibold">
                                {formatQuantity(item.quantity)}
                                {item.unit ? ` ${item.unit}` : ""}{" "}
                              </span>
                            )}
                            {item.quantity == null && item.unit && (
                              <span className="font-semibold">
                                {item.unit}{" "}
                              </span>
                            )}
                            <span>{item.name}</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          aria-label={`Eliminar ${item.name}`}
                          onClick={() => handleDelete(item.id)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
