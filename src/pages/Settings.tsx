import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Archive,
  Check,
  Clapperboard,
  Cloud,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_SETTINGS,
  loadSettings,
  recordLastCloudSync,
  saveSettings,
  type AppSettings,
} from "../lib/settings";
import {
  exportDatabaseJson,
  exportDatabaseZip,
  importDatabaseJson,
  importDatabaseZip,
  syncWithCloud,
  testCloudSync,
} from "../lib/tauri";
import type { AiProvider, CloudSyncStats, MergeStats } from "../lib/types";
import { clearRecipeImageCache } from "../lib/useRecipeImage";

interface SettingsProps {
  onDatabaseImported: () => void;
}

const BACKUP_JSON_FILENAME = "recetario_backup.json";
const BACKUP_ZIP_FILENAME = "recetario_backup.zip";

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Error al leer el archivo."));
    reader.readAsDataURL(file);
  });
}

async function shareOrDownloadBlob(
  blob: Blob,
  filename: string,
  title: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: blob.type });

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (shareErr) {
      if (shareErr instanceof DOMException && shareErr.name === "AbortError") {
        return "cancelled";
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}

export function Settings({ onDatabaseImported }: SettingsProps) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [mergeStats, setMergeStats] = useState<MergeStats | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [cloudTesting, setCloudTesting] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudStats, setCloudStats] = useState<CloudSyncStats | null>(null);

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

  const activeModel =
    settings.ai_provider === "openai"
      ? settings.openai_model
      : settings.gemini_model;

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

  function setActiveModel(value: string) {
    setSettings((prev) =>
      prev.ai_provider === "openai"
        ? { ...prev, openai_model: value }
        : { ...prev, gemini_model: value },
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

  async function handleExportZip() {
    setExporting(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const zipBase64 = await exportDatabaseZip();
      const blob = base64ToBlob(zipBase64, "application/zip");
      const result = await shareOrDownloadBlob(
        blob,
        BACKUP_ZIP_FILENAME,
        "Copia completa de Vittlo (con imágenes)",
      );
      if (result === "shared") {
        setSyncMessage("Copia ZIP con imágenes compartida.");
      } else if (result === "downloaded") {
        setSyncMessage(`Archivo ${BACKUP_ZIP_FILENAME} exportado con imágenes.`);
      }
    } catch (err) {
      setSyncError(`Error al exportar ZIP: ${String(err)}`);
    } finally {
      setExporting(false);
    }
  }

  async function handleExportJson() {
    setExporting(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const json = await exportDatabaseJson();
      const blob = new Blob([json], { type: "application/json" });
      const result = await shareOrDownloadBlob(
        blob,
        BACKUP_JSON_FILENAME,
        "Copia de seguridad de Vittlo",
      );
      if (result === "shared") {
        setSyncMessage("Copia JSON compartida.");
      } else if (result === "downloaded") {
        setSyncMessage(`Archivo ${BACKUP_JSON_FILENAME} exportado.`);
      }
    } catch (err) {
      setSyncError(`Error al exportar JSON: ${String(err)}`);
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyJson() {
    setExporting(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const json = await exportDatabaseJson();
      await navigator.clipboard.writeText(json);
      setSyncMessage("JSON de copia de seguridad copiado al portapapeles.");
    } catch (err) {
      setSyncError(`No se pudo copiar el JSON: ${String(err)}`);
    } finally {
      setExporting(false);
    }
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setSyncError(null);
    setSyncMessage(null);
    setMergeStats(null);
    try {
      const isZip =
        file.name.toLowerCase().endsWith(".zip") ||
        file.type === "application/zip" ||
        file.type === "application/x-zip-compressed";

      let stats: MergeStats;
      if (isZip) {
        const b64 = await readFileAsBase64(file);
        stats = await importDatabaseZip(b64);
        clearRecipeImageCache();
        setSyncMessage("Copia ZIP (con imágenes) importada y combinada.");
      } else {
        const text = await file.text();
        stats = await importDatabaseJson(text);
        setSyncMessage("Copia JSON importada y combinada correctamente.");
      }

      setMergeStats(stats);
      onDatabaseImported();
    } catch (err) {
      setSyncError(String(err));
    } finally {
      setImporting(false);
      if (importInputRef.current) {
        importInputRef.current.value = "";
      }
    }
  }

  async function handleTestCloud() {
    setCloudTesting(true);
    setCloudError(null);
    setCloudMessage(null);
    try {
      const msg = await testCloudSync({
        turso_url: settings.turso_url.trim(),
        auth_token: settings.turso_auth_token.trim(),
      });
      setCloudMessage(msg);
    } catch (err) {
      setCloudError(String(err));
    } finally {
      setCloudTesting(false);
    }
  }

  async function handleCloudSync() {
    setCloudSyncing(true);
    setCloudError(null);
    setCloudMessage(null);
    setCloudStats(null);
    try {
      await saveSettings(settings);
      const stats = await syncWithCloud({
        turso_url: settings.turso_url.trim(),
        auth_token: settings.turso_auth_token.trim(),
      });
      await recordLastCloudSync(stats.synced_at);
      setSettings((prev) => ({ ...prev, last_cloud_sync_at: stats.synced_at }));
      setCloudStats(stats);
      setCloudMessage("Sincronización completada.");
      if (stats.pulled > 0) {
        onDatabaseImported();
      }
    } catch (err) {
      setCloudError(String(err));
    } finally {
      setCloudSyncing(false);
    }
  }

  return (
    <div className="min-h-dvh pb-28 md:pb-10">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
        <div className="mx-auto max-w-4xl px-4 py-3.5 md:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <SettingsIcon className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-stone-900">
                Ajustes
              </h1>
              <p className="text-xs text-stone-500">
                IA local (BYOK) y portabilidad PC ↔ Móvil
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-5 md:px-6 md:pt-6 lg:px-8">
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
                    settings.ai_provider === "openai" ? "sk-..." : "AIza..."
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

            <div>
              <label
                htmlFor="ai-model"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-stone-500"
              >
                Modelo de{" "}
                {settings.ai_provider === "openai" ? "OpenAI" : "Gemini"}
              </label>
              <input
                id="ai-model"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={activeModel}
                onChange={(e) => setActiveModel(e.target.value)}
                placeholder={
                  settings.ai_provider === "openai"
                    ? DEFAULT_OPENAI_MODEL
                    : DEFAULT_GEMINI_MODEL
                }
                className="h-11 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            <div className="border-t border-stone-100 pt-4">
              <div className="mb-2 flex items-center gap-2">
                <Clapperboard className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Microservicio Reels / TikTok (opcional)
                </span>
              </div>
              <p className="mb-3 text-xs leading-relaxed text-stone-500">
                Conecta tu instancia de{" "}
                <code className="rounded bg-stone-100 px-1 py-0.5 text-[11px] text-stone-700">
                  services/social-extractor
                </code>{" "}
                para extraer transcripción o audio de vídeos sociales.
              </p>

              <div className="space-y-3">
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    id="social-extractor-url"
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={settings.social_extractor_url}
                    onChange={(e) => {
                      setSettings((prev) => ({
                        ...prev,
                        social_extractor_url: e.target.value,
                      }));
                      setSavedFeedback(false);
                    }}
                    placeholder="http://localhost:8000"
                    className="h-11 w-full rounded-xl border border-stone-200 bg-stone-50 pl-10 pr-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <input
                  id="social-extractor-token"
                  type={showKey ? "text" : "password"}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={settings.social_extractor_token}
                  onChange={(e) => {
                    setSettings((prev) => ({
                      ...prev,
                      social_extractor_token: e.target.value,
                    }));
                    setSavedFeedback(false);
                  }}
                  placeholder="Bearer token (opcional)"
                  className="h-11 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
                />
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

        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
                Cloud Sync (Turso / libSQL)
              </h2>
            </div>
            {settings.last_cloud_sync_at && (
              <span className="text-[11px] text-stone-500">
                Última:{" "}
                {new Date(settings.last_cloud_sync_at).toLocaleString("es-ES", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            )}
          </div>

          <p className="text-sm leading-relaxed text-stone-600">
            Sincronización bidireccional opcional con tu base de datos{" "}
            <span className="font-medium text-stone-800">Turso / libSQL</span>{" "}
            vía HTTP API usando{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
              UUIDv7
            </code>{" "}
            y{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
              updated_at
            </code>
            . Funciona 100% offline si no se configura.
          </p>

          <div className="space-y-3">
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                value={settings.turso_url}
                onChange={(e) => {
                  setSettings((prev) => ({
                    ...prev,
                    turso_url: e.target.value,
                  }));
                  setSavedFeedback(false);
                }}
                placeholder="libsql://mi-vittlo-usuario.turso.io"
                className="h-11 w-full rounded-xl border border-stone-200 bg-stone-50 pl-10 pr-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>

            <input
              type={showKey ? "text" : "password"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={settings.turso_auth_token}
              onChange={(e) => {
                setSettings((prev) => ({
                  ...prev,
                  turso_auth_token: e.target.value,
                }));
                setSavedFeedback(false);
              }}
              placeholder="Turso Auth Token (JWT)"
              className="h-11 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
            />

            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2">
              <span className="text-sm font-medium text-stone-800">
                Sincronización automática en segundo plano
              </span>
              <input
                type="checkbox"
                checked={settings.cloud_sync_auto}
                onChange={(e) => {
                  const next = {
                    ...settings,
                    cloud_sync_auto: e.target.checked,
                  };
                  setSettings(next);
                  void saveSettings(next);
                }}
                className="h-5 w-5 accent-amber-600"
              />
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={cloudTesting || cloudSyncing || !settings.turso_url.trim()}
              onClick={handleTestCloud}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 text-sm font-medium text-stone-800 active:scale-[0.98] disabled:opacity-50"
            >
              {cloudTesting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Cloud className="h-4 w-4 text-amber-600" />
              )}
              <span>Probar</span>
            </button>

            <button
              type="button"
              disabled={cloudSyncing || cloudTesting || !settings.turso_url.trim()}
              onClick={handleCloudSync}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-xs active:scale-[0.98] disabled:opacity-50"
            >
              {cloudSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>
                {cloudSyncing ? "Sincronizando..." : "Sincronizar ahora"}
              </span>
            </button>
          </div>

          {cloudError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {cloudError}
            </div>
          )}

          {cloudMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <div className="flex items-center gap-2 font-medium">
                <Check className="h-4 w-4 shrink-0" />
                <span>{cloudMessage}</span>
              </div>
              {cloudStats && (
                <p className="mt-1.5 text-xs text-emerald-900/90">
                  Subidos: {cloudStats.pushed} ({cloudStats.recipes_pushed}{" "}
                  recetas, {cloudStats.shopping_pushed} compra,{" "}
                  {cloudStats.planner_pushed} menú) · Descargados:{" "}
                  {cloudStats.pulled} ({cloudStats.recipes_pulled} recetas,{" "}
                  {cloudStats.shopping_pulled} compra,{" "}
                  {cloudStats.planner_pulled} menú).
                </p>
              )}
            </div>
          )}
        </section>

        <section className="space-y-3.5 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Portabilidad y copias (ZIP / JSON)
            </h2>
          </div>

          <p className="text-sm leading-relaxed text-stone-600">
            Exporta tu recetario completo en{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
              .zip
            </code>{" "}
            (con fotos incluidas) o en{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
              .json
            </code>
            . Al importar se combinan cambios conservando siempre el más
            reciente por{" "}
            <code className="rounded bg-stone-100 px-1 py-0.5 text-xs text-stone-800">
              updated_at
            </code>
            .
          </p>

          <input
            ref={importInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            disabled={importing}
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            disabled={exporting || importing}
            onClick={handleExportZip}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
            <span>Exportar ZIP (recetas + imágenes)</span>
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={exporting || importing}
              onClick={handleExportJson}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-4 text-sm font-medium text-stone-800 transition active:scale-[0.98] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>Exportar solo JSON</span>
            </button>

            <button
              type="button"
              disabled={exporting || importing}
              onClick={handleCopyJson}
              aria-label="Copiar JSON al portapapeles"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700 active:scale-95 disabled:opacity-60"
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={importing || exporting}
            onClick={() => importInputRef.current?.click()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800 transition active:scale-[0.98] disabled:opacity-60"
          >
            {importing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Importando y combinando...</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 text-amber-600" />
                <span>Importar copia (.zip o .json)</span>
              </>
            )}
          </button>

          {syncError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {syncError}
            </div>
          )}

          {syncMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <div className="flex items-center gap-2 font-medium">
                <Check className="h-4 w-4 shrink-0" />
                <span>{syncMessage}</span>
              </div>
              {mergeStats && (
                <p className="mt-1.5 text-xs text-emerald-900/90">
                  Recetas: +{mergeStats.recipes_inserted} nuevas,{" "}
                  {mergeStats.recipes_updated} actualizadas,{" "}
                  {mergeStats.recipes_skipped} sin cambios · Etiquetas: +
                  {mergeStats.tags_inserted} nuevas, {mergeStats.tags_updated}{" "}
                  actualizadas.
                </p>
              )}
            </div>
          )}
        </section>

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
              del dispositivo y nunca se incluye en las copias de seguridad
              exportadas.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
