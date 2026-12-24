import { Preferences } from "@capacitor/preferences";
import type {
  ConnectionInfo,
  MobileBusinessCapabilities,
  SessionUser,
} from "./types";

const KEY_CONNECTION = "meser.connection";
const KEY_SESSION = "meser.session";
const KEY_LAST_USER = "meser.lastUser";
const KEY_DEVICE_ID = "meser.deviceId";

let cachedDeviceId: string | null = null;
let deviceIdPromise: Promise<string> | null = null;

function generateDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getOrCreateDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  if (deviceIdPromise) return deviceIdPromise;

  deviceIdPromise = (async () => {
    try {
      const { value } = await Preferences.get({ key: KEY_DEVICE_ID });
      const existing = value?.trim();
      if (existing) {
        cachedDeviceId = existing;
        return existing;
      }
      const created = generateDeviceId();
      cachedDeviceId = created;
      await Preferences.set({ key: KEY_DEVICE_ID, value: created });
      return created;
    } finally {
      deviceIdPromise = null;
    }
  })();

  return deviceIdPromise;
}

export function getDeviceName(): string {
  if (typeof navigator === "undefined" || !navigator.userAgent) {
    return "Meser Móvil";
  }
  const ua = navigator.userAgent;
  const androidMatch = ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|;|\))/i);
  if (androidMatch?.[1]) {
    const model = androidMatch[1].replace(/[^\x20-\xFF]/g, "").replace(/\s+/g, " ").trim();
    if (model && model.toUpperCase() !== "K" && !/^(wv|linux|u)$/i.test(model)) {
      return model.slice(0, 40);
    }
  }
  if (/Android/i.test(ua)) {
    return "Meser Android";
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return "Meser iOS";
  }
  return "Meser Móvil";
}

export interface StoredConnection {
  host: string;
  port: number;
  clientId: string;
  clientName: string;
  clientLogo?: string | null;
  businessType?: string;
  capabilities?: Partial<MobileBusinessCapabilities>;
}

export async function getConnection(): Promise<StoredConnection | null> {
  const { value } = await Preferences.get({ key: KEY_CONNECTION });
  if (!value) return null;
  try {
    return JSON.parse(value) as StoredConnection;
  } catch {
    return null;
  }
}

export async function saveConnection(conn: StoredConnection): Promise<void> {
  await Preferences.set({ key: KEY_CONNECTION, value: JSON.stringify(conn) });
}

export async function saveConnectionFromInfo(info: ConnectionInfo): Promise<void> {
  await saveConnection({
    host: info.host || info.hosts?.[0] || "localhost",
    port: info.port,
    clientId: info.clientId ?? "",
    clientName: info.clientName ?? "",
    clientLogo: info.clientLogo ?? null,
    businessType: info.businessType,
    capabilities: info.capabilities,
  });
}

export async function clearConnection(): Promise<void> {
  await Preferences.remove({ key: KEY_CONNECTION });
}

export async function getSession(): Promise<SessionUser | null> {
  const { value } = await Preferences.get({ key: KEY_SESSION });
  if (!value) return null;
  try {
    return JSON.parse(value) as SessionUser;
  } catch {
    return null;
  }
}

export async function saveSession(session: SessionUser): Promise<void> {
  await Preferences.set({ key: KEY_SESSION, value: JSON.stringify(session) });
}

export async function clearSession(): Promise<void> {
  await Preferences.remove({ key: KEY_SESSION });
}

export async function getLastUser(): Promise<string> {
  const { value } = await Preferences.get({ key: KEY_LAST_USER });
  return value ?? "";
}

export async function saveLastUser(username: string): Promise<void> {
  await Preferences.set({ key: KEY_LAST_USER, value: username });
}