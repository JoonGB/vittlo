import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { saveRecipe, saveRecipeImage } from "../lib/tauri";
import { useRecipeImage } from "../lib/useRecipeImage";
import type {
  Ingredient,
  Recipe,
  RecipeDraft,
  RecipeInput,
  Step,
} from "../lib/types";

interface RecipeEditorProps {
  initialRecipe?: Recipe | null;
  initialDraft?: RecipeDraft | null;
  onCancel: () => void;
  onSaved: (recipe: Recipe) => void;
}

interface IngredientFormRow {
  name: string;
  quantity: string;
  unit: string;
  note: string;
}

function emptyIngredient(): IngredientFormRow {
  return { name: "", quantity: "", unit: "", note: "" };
}

function parseOptionalInt(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) || parsed < 0 ? null : parsed;
}

function parseOptionalFloat(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function RecipeEditor({
  initialRecipe,
  initialDraft,
  onCancel,
  onSaved,
}: RecipeEditorProps) {
  const source = initialRecipe ?? initialDraft ?? null;
  const isEditing = Boolean(initialRecipe);
  const isImportedDraft = !isEditing && Boolean(initialDraft);

  const [title, setTitle] = useState(source?.title ?? "");
  const [description, setDescription] = useState(source?.description ?? "");
  const [servings, setServings] = useState(String(source?.servings ?? 2));
  const [prepTime, setPrepTime] = useState(
    source?.prep_time_min != null ? String(source.prep_time_min) : "",
  );
  const [cookTime, setCookTime] = useState(
    source?.cook_time_min != null ? String(source.cook_time_min) : "",
  );
  const [sourceUrl, setSourceUrl] = useState(source?.source_url ?? "");
  const [imagePath, setImagePath] = useState<string | null>(
    source?.image_path ?? null,
  );
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const imageSrc = useRecipeImage(imagePath);
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [tags, setTags] = useState<string[]>(source?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [ingredients, setIngredients] = useState<IngredientFormRow[]>(() =>
    source && source.ingredients.length > 0
      ? source.ingredients.map((item) => ({
          name: item.name,
          quantity: item.quantity != null ? String(item.quantity) : "",
          unit: item.unit ?? "",
          note: item.note ?? "",
        }))
      : [emptyIngredient()],
  );
  const [steps, setSteps] = useState<string[]>(() =>
    source && source.steps.length > 0
      ? [...source.steps]
          .sort((a, b) => a.order - b.order)
          .map((s) => s.instruction)
      : [""],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addTag() {
    const clean = tagInput.trim();
    if (!clean) return;
    const exists = tags.some((t) => t.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      setTags((prev) => [...prev, clean]);
    }
    setTagInput("");
  }

  function removeTag(tagToRemove: string) {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  }

  async function handleImageSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("No se pudo leer la imagen."));
        reader.onerror = () => reject(new Error("Error al leer la imagen."));
        reader.readAsDataURL(file);
      });
      const storedFilename = await saveRecipeImage(dataUrl);
      setImagePath(storedFilename);
    } catch (err) {
      setError(String(err));
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
    }
  }

  function updateIngredient(
    index: number,
    field: keyof IngredientFormRow,
    value: string,
  ) {
    setIngredients((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  function removeIngredient(index: number) {
    setIngredients((prev) =>
      prev.length <= 1 ? [emptyIngredient()] : prev.filter((_, i) => i !== index),
    );
  }

  function updateStep(index: number, value: string) {
    setSteps((prev) => prev.map((s, i) => (i === index ? value : s)));
  }

  function moveStep(index: number, direction: -1 | 1) {
    setSteps((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function removeStep(index: number) {
    setSteps((prev) =>
      prev.length <= 1 ? [""] : prev.filter((_, i) => i !== index),
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("El título de la receta es obligatorio.");
      return;
    }

    const parsedServings = parseOptionalFloat(servings);
    const parsedIngredients: Ingredient[] = ingredients
      .map((row) => ({
        name: row.name.trim(),
        quantity: parseOptionalFloat(row.quantity),
        unit: row.unit.trim() || null,
        ...(row.note.trim() ? { note: row.note.trim() } : {}),
      }))
      .filter((item) => item.name.length > 0);

    const parsedSteps: Step[] = steps
      .map((instruction) => instruction.trim())
      .filter((instruction) => instruction.length > 0)
      .map((instruction, index) => ({
        order: index + 1,
        instruction,
      }));

    const pendingTag = tagInput.trim();
    const finalTags =
      pendingTag &&
      !tags.some((t) => t.toLowerCase() === pendingTag.toLowerCase())
        ? [...tags, pendingTag]
        : tags;

    const payload: RecipeInput = {
      id: initialRecipe?.id ?? null,
      title: cleanTitle,
      description: description.trim() || null,
      image_path: imagePath,
      source_url: sourceUrl.trim() || null,
      servings: parsedServings && parsedServings > 0 ? parsedServings : 1,
      prep_time_min: parseOptionalInt(prepTime),
      cook_time_min: parseOptionalInt(cookTime),
      ingredients: parsedIngredients,
      steps: parsedSteps,
      tags: finalTags,
      notes: notes.trim() || null,
    };

    setSaving(true);
    setError(null);
    try {
      const saved = await saveRecipe(payload);
      onSaved(saved);
    } catch (err) {
      setError(String(err));
      setSaving(false);
    }
  }

  return (
    <div className="safe-bottom min-h-dvh pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3 md:px-6 lg:px-8">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-stone-700 hover:bg-stone-200/70 active:scale-95"
          >
            <ArrowLeft className="h-5 w-5" />
            <span>Cancelar</span>
          </button>

          <h1 className="text-base font-semibold text-stone-900">
            {isEditing
              ? "Editar receta"
              : isImportedDraft
                ? "Revisar receta"
                : "Nueva receta"}
          </h1>

          <button
            type="submit"
            form="recipe-editor-form"
            disabled={saving}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs active:scale-95 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Guardando" : "Guardar"}</span>
          </button>
        </div>
      </header>

      <form
        id="recipe-editor-form"
        onSubmit={handleSubmit}
        className="mx-auto max-w-4xl space-y-6 px-4 pt-5 md:px-6 md:pt-6 lg:px-8"
      >
        {isImportedDraft && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Receta importada. Revisa los campos y pulsa{" "}
            <span className="font-semibold">Guardar</span> para añadirla a tu
            recetario.
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <span className="block text-xs font-semibold uppercase tracking-wide text-stone-500">
            Foto de la receta
          </span>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            disabled={uploadingImage}
            onChange={handleImageSelected}
            className="hidden"
          />

          {imageSrc ? (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
                <img
                  src={imageSrc}
                  alt={title || "Foto de la receta"}
                  className="max-h-56 w-full object-cover"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => imageInputRef.current?.click()}
                  className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm font-medium text-stone-800 active:scale-[0.98]"
                >
                  {uploadingImage ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4 text-amber-600" />
                  )}
                  <span>Cambiar foto</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => setImagePath(null)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 text-sm font-medium text-red-600 active:scale-95"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Quitar</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => imageInputRef.current?.click()}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 text-sm font-medium text-stone-700 transition active:scale-[0.98] disabled:opacity-60"
            >
              {uploadingImage ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
                  <span>Comprimiendo y guardando foto...</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4 text-amber-600" />
                  <span>Añadir foto (se comprime en local)</span>
                </>
              )}
            </button>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4">
          <div>
            <label
              htmlFor="recipe-title"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
            >
              Título *
            </label>
            <input
              id="recipe-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Tortilla de patatas"
              className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="recipe-description"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
            >
              Descripción
            </label>
            <textarea
              id="recipe-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Breve resumen de la receta..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="recipe-servings"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
              >
                Raciones
              </label>
              <input
                id="recipe-servings"
                type="number"
                inputMode="decimal"
                step="any"
                min="0.5"
                value={servings}
                onChange={(e) => setServings(e.target.value)}
                className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="recipe-prep"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
              >
                Prep (min)
              </label>
              <input
                id="recipe-prep"
                type="number"
                inputMode="numeric"
                min="0"
                value={prepTime}
                onChange={(e) => setPrepTime(e.target.value)}
                placeholder="15"
                className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="recipe-cook"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
              >
                Cocción
              </label>
              <input
                id="recipe-cook"
                type="number"
                inputMode="numeric"
                min="0"
                value={cookTime}
                onChange={(e) => setCookTime(e.target.value)}
                placeholder="25"
                className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="recipe-source"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
            >
              URL de origen (opcional)
            </label>
            <input
              id="recipe-source"
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://..."
              className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
            Etiquetas
          </h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTag();
                }
              }}
              placeholder="Ej. Cena, Rápida, Vegetariana"
              className="h-11 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={addTag}
              className="inline-flex h-11 items-center gap-1 rounded-xl border border-stone-200 bg-stone-100 px-3.5 text-sm font-medium text-stone-800 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Añadir
            </button>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 py-1 pl-3 pr-2 text-xs font-medium text-amber-800"
                >
                  {tag}
                  <button
                    type="button"
                    aria-label={`Quitar ${tag}`}
                    onClick={() => removeTag(tag)}
                    className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-amber-200/70"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Ingredientes
            </h2>
            <button
              type="button"
              onClick={() =>
                setIngredients((prev) => [...prev, emptyIngredient()])
              }
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-50 px-3 text-xs font-semibold text-amber-800 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Añadir
            </button>
          </div>

          <div className="space-y-3">
            {ingredients.map((row, index) => (
              <div
                key={index}
                className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) =>
                      updateIngredient(index, "name", e.target.value)
                    }
                    placeholder="Ingrediente (ej. Huevos)"
                    className="h-11 flex-1 rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Eliminar ingrediente"
                    onClick={() => removeIngredient(index)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-stone-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={row.quantity}
                    onChange={(e) =>
                      updateIngredient(index, "quantity", e.target.value)
                    }
                    placeholder="Cant."
                    className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={row.unit}
                    onChange={(e) =>
                      updateIngredient(index, "unit", e.target.value)
                    }
                    placeholder="Unidad (g, ml)"
                    className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={row.note}
                    onChange={(e) =>
                      updateIngredient(index, "note", e.target.value)
                    }
                    placeholder="Nota"
                    className="h-10 rounded-xl border border-stone-200 bg-white px-3 text-sm text-stone-900 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Pasos
            </h2>
            <button
              type="button"
              onClick={() => setSteps((prev) => [...prev, ""])}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-50 px-3 text-xs font-semibold text-amber-800 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Añadir paso
            </button>
          </div>

          <div className="space-y-3">
            {steps.map((instruction, index) => (
              <div
                key={index}
                className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
                    {index + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Subir paso"
                      disabled={index === 0}
                      onClick={() => moveStep(index, -1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-200 disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Bajar paso"
                      disabled={index === steps.length - 1}
                      onClick={() => moveStep(index, 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-200 disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Eliminar paso"
                      onClick={() => removeStep(index)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={instruction}
                  onChange={(e) => updateStep(index, e.target.value)}
                  placeholder={`Describe el paso ${index + 1}...`}
                  className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-900 focus:border-amber-500 focus:outline-none"
                />
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-4">
          <label
            htmlFor="recipe-notes"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
          >
            Notas adicionales
          </label>
          <textarea
            id="recipe-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Trucos, sustituciones o consejos de conservación..."
            className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-stone-900 focus:border-amber-500 focus:bg-white focus:outline-none"
          />
        </section>

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 text-base font-semibold text-white shadow-sm active:scale-[0.99] disabled:opacity-60"
        >
          <Save className="h-5 w-5" />
          <span>{saving ? "Guardando receta..." : "Guardar receta"}</span>
        </button>
      </form>
    </div>
  );
}
