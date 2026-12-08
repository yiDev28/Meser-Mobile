import { Capacitor, CapacitorHttp } from "@capacitor/core";

export const APP_VERSION = __APP_VERSION__;

const UPDATES_BASE_URL = "https://meser-updates.yiduard.dev/meser-mobile";
const LATEST_MANIFEST_URL = `${UPDATES_BASE_URL}/latest.json`;
const DEFAULT_DOWNLOAD_URL = `${UPDATES_BASE_URL}/Meser-Mobile.apk`;

export interface MobileUpdateInfo {
  version: string;
  downloadUrl: string;
  size?: number;
  sha256?: string;
}

interface RawManifest {
  version?: unknown;
  apkFile?: unknown;
  downloadUrl?: unknown;
  size?: unknown;
  sha256?: unknown;
}

function parseSemver(version: string): [number, number, number] {
  const [major = 0, minor = 0, patch = 0] = version
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  return [major, minor, patch];
}

export function isNewerVersion(remote: string, current: string): boolean {
  const [rMaj, rMin, rPat] = parseSemver(remote);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (rMaj !== cMaj) return rMaj > cMaj;
  if (rMin !== cMin) return rMin > cMin;
  return rPat > cPat;
}

async function fetchManifest(): Promise<RawManifest | null> {
  const url = `${LATEST_MANIFEST_URL}?t=${Date.now()}`;

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url,
      connectTimeout: 4000,
      readTimeout: 4000,
      headers: { "Cache-Control": "no-cache" },
    });
    if (res.status < 200 || res.status >= 300) return null;
    if (typeof res.data === "string") {
      return JSON.parse(res.data) as RawManifest;
    }
    return (res.data ?? null) as RawManifest | null;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as RawManifest;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function checkForMobileUpdate(): Promise<MobileUpdateInfo | null> {
  try {
    const data = await fetchManifest();
    if (!data || typeof data.version !== "string" || !isNewerVersion(data.version, APP_VERSION)) {
      return null;
    }
    const versionedFallback =
      typeof data.apkFile === "string" && data.apkFile.endsWith(".apk")
        ? `${UPDATES_BASE_URL}/${encodeURIComponent(data.apkFile)}`
        : DEFAULT_DOWNLOAD_URL;
    const downloadUrl =
      typeof data.downloadUrl === "string" && data.downloadUrl.startsWith("https://")
        ? data.downloadUrl
        : versionedFallback;
    return {
      version: data.version,
      downloadUrl,
      size: typeof data.size === "number" ? data.size : undefined,
      sha256: typeof data.sha256 === "string" ? data.sha256 : undefined,
    };
  } catch {
    return null;
  }
}
