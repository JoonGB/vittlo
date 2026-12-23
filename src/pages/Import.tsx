import { useState, type FormEvent } from "react";
import { Download, Globe, Link2, Loader2, PenLine, X } from "lucide-react";
import { scrapeRecipeUrl } from "../lib/tauri";
import type { RecipeDraft } from "../lib/types";

interface ImportProps {
  onImported: (draft: RecipeDraft) => void;
  onCreateManual: () => void;
}

export function Import({ onImported, onCreateManual }: ImportProps) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Pega la URL de una receta para importarla.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const draft = await scrapeRecipeUrl(trimmed);
      onImported(draft);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh pb-28">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-900">
                Importar receta
              </h1>
              <p className="text-xs text-stone-500">
                Extrae ingredientes y pasos desde una web (JSON-LD)
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
        >
          <div>
            <label
              htmlFor="import-url"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
            >
              URL de la receta
            </label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="import-url"
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                value={url}
                disabled={loading}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://ejemplo.com/receta-paella"
                className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 pl-10 pr-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:opacity-60"
              />
              {url && !loading && (
                <button
                  type="button"
                  aria-label="Limpiar URL"
                  onClick={() => {
                    setUrl("");
                    setError(null);
                  }}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analizando página...</span>
              </>
            ) : (
              <>
                <Globe className="h-4 w-4" />
                <span>Importar desde URL</span>
              </>
            )}
          </button>
        </form>

        <section className="rounded-2xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-stone-900">
            ¿Cómo funciona?
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
            Vittlo descarga la página directamente desde tu dispositivo y lee
            los datos estructurados{" "}
            <span className="font-medium text-stone-800">schema.org/Recipe</span>
            . Después podrás revisar y ajustar ingredientes, raciones y pasos
            antes de guardarla.
          </p>
        </section>

        <button
          type="button"
          onClick={onCreateManual}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700 transition active:scale-[0.98]"
        >
          <PenLine className="h-4 w-4 text-amber-600" />
          <span>¿Prefieres escribirla a mano? Crear manualmente</span>
        </button>
      </main>
    </div>
  );
}
