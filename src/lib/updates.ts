export const APP_VERSION = __APP_VERSION__;

const LATEST_MANIFEST_URL = "https://meser-updates.yiduard.dev/meser-mobile/latest.json";
const DEFAULT_DOWNLOAD_URL = "https://meser-updates.yiduard.dev/meser-mobile/Meser-Mobile.apk";

export interface MobileUpdateInfo {
  version: string;
  downloadUrl: string;
  size?: number;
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

export async function checkForMobileUpdate(): Promise<MobileUpdateInfo | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${LATEST_MANIFEST_URL}?t=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      version?: unknown;
      downloadUrl?: unknown;
      size?: unknown;
    };
    if (typeof data.version !== "string" || !isNewerVersion(data.version, APP_VERSION)) {
      return null;
    }
    const downloadUrl =
      typeof data.downloadUrl === "string" && data.downloadUrl.startsWith("https://")
        ? data.downloadUrl
        : DEFAULT_DOWNLOAD_URL;
    return {
      version: data.version,
      downloadUrl,
      size: typeof data.size === "number" ? data.size : undefined,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
