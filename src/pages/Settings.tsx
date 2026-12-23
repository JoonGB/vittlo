import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type AppSettings,
} from "../lib/settings";
import type { AiProvider } from "../lib/types";

export function Settings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSettings()
      .then((loaded) => {
        if (!cancelled) {
          setSettings(loaded);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(`No se pudo cargar la configuración: ${String(err)}`);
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

  const activeKey =
    settings.ai_provider === "openai"
      ? settings.openai_api_key
      : settings.gemini_api_key;

  function setProvider(provider: AiProvider) {
    setSettings((prev) => ({ ...prev, ai_provider: provider }));
    setSavedFeedback(false);
  }

  function setActiveKey(value: string) {
    setSettings((prev) =>
      prev.ai_provider === "openai"
        ? { ...prev, openai_api_key: value }
        : { ...prev, gemini_api_key: value },
    );
    setSavedFeedback(false);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedFeedback(false);
    try {
      await saveSettings(settings);
      setSavedFeedback(true);
    } catch (err) {
      setError(`No se pudo guardar: ${String(err)}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleClearKey() {
    const next: AppSettings =
      settings.ai_provider === "openai"
        ? { ...settings, openai_api_key: "" }
        : { ...settings, gemini_api_key: "" };
    setSettings(next);
    setSaving(true);
    setError(null);
    setSavedFeedback(false);
    try {
      await saveSettings(next);
      setSavedFeedback(true);
    } catch (err) {
      setError(`No se pudo borrar la clave: ${String(err)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-dvh pb-28">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <SettingsIcon className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-900">
                Ajustes
              </h1>
              <p className="text-xs text-stone-500">
                Configuración de IA local (BYOK)
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        {loading ? (
          <div className="h-56 animate-pulse rounded-2xl border border-stone-200 bg-white" />
        ) : (
          <form
            onSubmit={handleSave}
            className="space-y-5 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
          >
            <div>
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-stone-500">
                Proveedor de IA
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProvider("gemini")}
                  className={`flex min-h-14 flex-col items-start justify-center rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                    settings.ai_provider === "gemini"
                      ? "border-amber-600 bg-amber-50 text-amber-900"
                      : "border-stone-200 bg-stone-50 text-stone-700"
                  }`}
                >
                  <span className="text-sm font-semibold">Google Gemini</span>
                  <span className="text-xs opacity-75">
                    Texto, fotos y PDF
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setProvider("openai")}
                  className={`flex min-h-14 flex-col items-start justify-center rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                    settings.ai_provider === "openai"
                      ? "border-amber-600 bg-amber-50 text-amber-900"
                      : "border-stone-200 bg-stone-50 text-stone-700"
                  }`}
                >
                  <span className="text-sm font-semibold">OpenAI</span>
                  <span className="text-xs opacity-75">Texto y fotos</span>
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="ai-api-key"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
              >
                API Key de{" "}
                {settings.ai_provider === "openai" ? "OpenAI" : "Gemini"}
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="ai-api-key"
                  type={showKey ? "text" : "password"}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={activeKey}
                  onChange={(e) => setActiveKey(e.target.value)}
                  placeholder={
                    settings.ai_provider === "openai"
                      ? "sk-..."
                      : "AIza..."
                  }
                  className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 pl-10 pr-12 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
                <button
                  type="button"
                  aria-label={showKey ? "Ocultar clave" : "Mostrar clave"}
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
                >
                  {showKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {savedFeedback && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <Check className="h-4 w-4 shrink-0" />
                <span>Ajustes guardados en este dispositivo.</span>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? "Guardando..." : "Guardar ajustes"}</span>
              </button>

              {activeKey.trim().length > 0 && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleClearKey}
                  aria-label="Borrar API Key"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 active:scale-95 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </form>
        )}

        <section className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-sm leading-relaxed text-stone-600">
            <p className="font-semibold text-stone-900">
              Privacidad local (BYOK)
            </p>
            <p className="mt-1">
              Tu API Key se almacena exclusivamente en el archivo local{" "}
              <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
                settings.json
              </code>{" "}
              del dispositivo y nunca se guarda ni exporta dentro de tu base de
              datos de recetas.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
