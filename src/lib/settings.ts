import { load } from "@tauri-apps/plugin-store";
import type { AiProvider } from "./types";

const SETTINGS_FILE = "settings.json";

export interface AppSettings {
  ai_provider: AiProvider;
  gemini_api_key: string;
  openai_api_key: string;
  social_extractor_url: string;
  social_extractor_token: string;
  turso_url: string;
  turso_auth_token: string;
  cloud_sync_auto: boolean;
  last_cloud_sync_at: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  ai_provider: "gemini",
  gemini_api_key: "",
  openai_api_key: "",
  social_extractor_url: "",
  social_extractor_token: "",
  turso_url: "",
  turso_auth_token: "",
  cloud_sync_auto: false,
  last_cloud_sync_at: "",
};

async function openSettingsStore() {
  return load(SETTINGS_FILE, {
    autoSave: false,
    defaults: { ...DEFAULT_SETTINGS },
  });
}

export async function loadSettings(): Promise<AppSettings> {
  const store = await openSettingsStore();
  const providerRaw = await store.get<string>("ai_provider");
  const geminiKey = await store.get<string>("gemini_api_key");
  const openaiKey = await store.get<string>("openai_api_key");
  const socialUrl = await store.get<string>("social_extractor_url");
  const socialToken = await store.get<string>("social_extractor_token");
  const tursoUrl = await store.get<string>("turso_url");
  const tursoToken = await store.get<string>("turso_auth_token");
  const cloudAuto = await store.get<boolean>("cloud_sync_auto");
  const lastSync = await store.get<string>("last_cloud_sync_at");

  const ai_provider: AiProvider =
    providerRaw === "openai" ? "openai" : "gemini";

  return {
    ai_provider,
    gemini_api_key: typeof geminiKey === "string" ? geminiKey : "",
    openai_api_key: typeof openaiKey === "string" ? openaiKey : "",
    social_extractor_url: typeof socialUrl === "string" ? socialUrl : "",
    social_extractor_token: typeof socialToken === "string" ? socialToken : "",
    turso_url: typeof tursoUrl === "string" ? tursoUrl : "",
    turso_auth_token: typeof tursoToken === "string" ? tursoToken : "",
    cloud_sync_auto: cloudAuto === true,
    last_cloud_sync_at: typeof lastSync === "string" ? lastSync : "",
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const store = await openSettingsStore();
  await store.set("ai_provider", settings.ai_provider);
  await store.set("gemini_api_key", settings.gemini_api_key.trim());
  await store.set("openai_api_key", settings.openai_api_key.trim());
  await store.set("social_extractor_url", settings.social_extractor_url.trim());
  await store.set(
    "social_extractor_token",
    settings.social_extractor_token.trim(),
  );
  await store.set("turso_url", settings.turso_url.trim());
  await store.set("turso_auth_token", settings.turso_auth_token.trim());
  await store.set("cloud_sync_auto", settings.cloud_sync_auto);
  await store.set("last_cloud_sync_at", settings.last_cloud_sync_at.trim());
  await store.save();
}

export async function recordLastCloudSync(timestamp: string): Promise<void> {
  const store = await openSettingsStore();
  await store.set("last_cloud_sync_at", timestamp);
  await store.save();
}

export function getActiveApiKey(settings: AppSettings): string {
  return settings.ai_provider === "openai"
    ? settings.openai_api_key.trim()
    : settings.gemini_api_key.trim();
}
