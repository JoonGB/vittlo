import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Camera,
  Clapperboard,
  Download,
  FileText,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  PenLine,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEFAULT_SETTINGS,
  getActiveApiKey,
  getActiveModel,
  loadSettings,
  type AppSettings,
} from "../lib/settings";
import {
  importRecipeFromSocial,
  importRecipeWithAi,
  scrapeRecipeUrl,
} from "../lib/tauri";
import type { RecipeDraft } from "../lib/types";

interface ImportProps {
  onImported: (draft: RecipeDraft) => void;
  onCreateManual: () => void;
  onOpenSettings: () => void;
}

type ImportMode = "url" | "ai" | "social";

interface AttachedFile {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string | null;
}

function readFileAsBase64(file: File): Promise<AttachedFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("No se pudo leer el archivo seleccionado."));
        return;
      }
      const base64 = result.slice(commaIdx + 1);
      const mimeType = file.type || "image/jpeg";
      resolve({
        name: file.name,
        mimeType,
        base64,
        previewUrl: mimeType.startsWith("image/") ? result : null,
      });
    };
    reader.onerror = () =>
      reject(new Error("Error al leer el archivo seleccionado."));
    reader.readAsDataURL(file);
  });
}

export function Import({
  onImported,
  onCreateManual,
  onOpenSettings,
}: ImportProps) {
  const [mode, setMode] = useState<ImportMode>("url");
  const [url, setUrl] = useState("");
  const [socialUrl, setSocialUrl] = useState("");
  const [recipeText, setRecipeText] = useState("");
  const [attachment, setAttachment] = useState<AttachedFile | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSettings()
      .then((loaded) => {
        if (!cancelled) {
          setSettings(loaded);
        }
      })
      .catch(() => {
        // Default empty settings if store fails to load
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeApiKey = getActiveApiKey(settings);
  const extractorUrl = settings.social_extractor_url.trim();
  const providerLabel =
    settings.ai_provider === "openai" ? "OpenAI" : "Gemini";

  async function handleUrlSubmit(e: FormEvent) {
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

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const parsed = await readFileAsBase64(file);
      setAttachment(parsed);
    } catch (err) {
      setError(String(err));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleAiSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeApiKey) {
      setError(
        `Configura tu API Key de ${providerLabel} en Ajustes para usar el importador IA.`,
      );
      return;
    }

    const trimmedText = recipeText.trim();
    if (!trimmedText && !attachment) {
      setError("Pega el texto de la receta o selecciona una foto/PDF.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const draft = await importRecipeWithAi({
        text: trimmedText || null,
        image_base64: attachment?.base64 ?? null,
        mime_type: attachment?.mimeType ?? null,
        api_key: activeApiKey,
        provider: settings.ai_provider,
        model: getActiveModel(settings),
      });
      onImported(draft);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSocialSubmit(e: FormEvent) {
    e.preventDefault();
    if (!extractorUrl) {
      setError(
        "Configura la URL del microservicio extractor en Ajustes antes de importar vídeos.",
      );
      return;
    }
    if (!activeApiKey) {
      setError(
        `Configura tu API Key de ${providerLabel} en Ajustes para estructurar el vídeo.`,
      );
      return;
    }
    const trimmed = socialUrl.trim();
    if (!trimmed) {
      setError("Pega la URL de un Reel, TikTok o YouTube Short.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const draft = await importRecipeFromSocial({
        url: trimmed,
        extractor_url: extractorUrl,
        extractor_token: settings.social_extractor_token.trim() || null,
        api_key: activeApiKey,
        provider: settings.ai_provider,
        model: getActiveModel(settings),
      });
      onImported(draft);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh pb-28 md:pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-4xl px-4 pb-3 pt-3.5 md:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-900">
                Importar receta
              </h1>
              <p className="text-xs text-stone-500">
                Web (JSON-LD), IA (texto/foto/PDF) o Reels/TikTok
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-stone-200 bg-white p-1">
            <button
              type="button"
              onClick={() => {
                setMode("url");
                setError(null);
              }}
              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition sm:text-sm ${
                mode === "url"
                  ? "bg-amber-600 text-white"
                  : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              <Globe className="h-4 w-4" />
              <span>URL</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("ai");
                setError(null);
              }}
              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition sm:text-sm ${
                mode === "ai"
                  ? "bg-amber-600 text-white"
                  : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span>IA</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("social");
                setError(null);
              }}
              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition sm:text-sm ${
                mode === "social"
                  ? "bg-amber-600 text-white"
                  : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              <Clapperboard className="h-4 w-4" />
              <span>Vídeo</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-5 md:px-6 md:pt-6 lg:px-8">
        {mode === "url" && (
          <>
            <form
              onSubmit={handleUrlSubmit}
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
                Vittlo descarga la página directamente desde tu dispositivo y
                lee los datos estructurados{" "}
                <span className="font-medium text-stone-800">
                  schema.org/Recipe
                </span>
                . Después podrás revisar y ajustar ingredientes, raciones y
                pasos antes de guardarla.
              </p>
            </section>
          </>
        )}

        {mode === "ai" && (
          <>
            {!activeApiKey && (
              <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start gap-2.5 text-sm text-amber-950">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p>
                    Necesitas configurar tu API Key de{" "}
                    <span className="font-semibold">{providerLabel}</span> para
                    extraer recetas con IA.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white active:scale-[0.98]"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Configurar API Key en Ajustes</span>
                </button>
              </div>
            )}

            <form
              onSubmit={handleAiSubmit}
              className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div>
                <label
                  htmlFor="ai-recipe-text"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
                >
                  Texto de la receta (opcional si adjuntas foto)
                </label>
                <textarea
                  id="ai-recipe-text"
                  rows={5}
                  disabled={loading}
                  value={recipeText}
                  onChange={(e) => setRecipeText(e.target.value)}
                  placeholder="Pega aquí una receta de WhatsApp, notas, descripción de vídeo o blog..."
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:opacity-60"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Foto de receta o PDF (opcional)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  disabled={loading}
                  onChange={handleFileChange}
                  className="hidden"
                />

                {attachment ? (
                  <div className="flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 p-2.5">
                    {attachment.previewUrl ? (
                      <img
                        src={attachment.previewUrl}
                        alt={attachment.name}
                        className="h-14 w-14 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                        <FileText className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-stone-900">
                        {attachment.name}
                      </p>
                      <p className="text-xs text-stone-500">
                        {attachment.mimeType}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      aria-label="Quitar archivo"
                      onClick={() => setAttachment(null)}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 text-sm font-medium text-stone-700 transition active:scale-[0.98] disabled:opacity-60"
                  >
                    <Camera className="h-4 w-4 text-amber-600" />
                    <span>Seleccionar foto, captura o PDF</span>
                  </button>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !activeApiKey}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Extrayendo con {providerLabel}...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Extraer receta con {providerLabel}</span>
                  </>
                )}
              </button>
            </form>
          </>
        )}

        {mode === "social" && (
          <>
            {(!extractorUrl || !activeApiKey) && (
              <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start gap-2.5 text-sm text-amber-950">
                  <Clapperboard className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <p>
                    {!extractorUrl && !activeApiKey
                      ? `Configura la URL del microservicio extractor y tu API Key de ${providerLabel} en Ajustes.`
                      : !extractorUrl
                        ? "Configura la URL de tu microservicio extractor (services/social-extractor) en Ajustes."
                        : `Configura tu API Key de ${providerLabel} en Ajustes para estructurar la receta.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white active:scale-[0.98]"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>Ir a Ajustes</span>
                </button>
              </div>
            )}

            <form
              onSubmit={handleSocialSubmit}
              className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div>
                <label
                  htmlFor="social-video-url"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
                >
                  Enlace de Instagram Reel, TikTok o YouTube Short
                </label>
                <div className="relative">
                  <Clapperboard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    id="social-video-url"
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={socialUrl}
                    disabled={loading}
                    onChange={(e) => setSocialUrl(e.target.value)}
                    placeholder="https://www.instagram.com/reel/..."
                    className="h-12 w-full rounded-xl border border-stone-200 bg-stone-50 pl-10 pr-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:opacity-60"
                  />
                  {socialUrl && !loading && (
                    <button
                      type="button"
                      aria-label="Limpiar enlace"
                      onClick={() => {
                        setSocialUrl("");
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
                disabled={loading || !extractorUrl || !activeApiKey}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Extrayendo vídeo y receta...</span>
                  </>
                ) : (
                  <>
                    <Clapperboard className="h-4 w-4" />
                    <span>Importar desde vídeo con {providerLabel}</span>
                  </>
                )}
              </button>
            </form>

            <section className="rounded-2xl border border-stone-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-stone-900">
                Pipeline opcional de vídeo
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                El microservicio opcional en{" "}
                <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
                  services/social-extractor
                </code>{" "}
                extrae subtítulos, transcripción o pista de audio mediante{" "}
                <span className="font-medium text-stone-800">yt-dlp</span> y
                Vittlo la convierte en receta usando tu API Key de{" "}
                <span className="font-medium text-stone-800">
                  {providerLabel}
                </span>
                .
              </p>
            </section>
          </>
        )}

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
