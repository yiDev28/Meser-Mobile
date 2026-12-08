import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface ApkUpdaterPlugin {
  isApkReady(options: { version: string; sha256?: string }): Promise<{ ready: boolean }>;
  downloadApk(options: {
    url: string;
    version: string;
    sha256?: string;
  }): Promise<{ status: "ready" | "in_progress"; fileName?: string }>;
  installApk(options: { version: string }): Promise<{ status: "launched" | "permission_required" }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (data: { progress: number }) => void
  ): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<ApkUpdaterPlugin>("ApkUpdater");

export function canUseNativeApkUpdater(): boolean {
  return Capacitor.getPlatform() === "android";
}

export async function isUpdateApkReady(version: string, sha256?: string): Promise<boolean> {
  if (!canUseNativeApkUpdater()) return false;
  try {
    const res = await plugin.isApkReady({ version, sha256 });
    return Boolean(res.ready);
  } catch {
    return false;
  }
}

export async function downloadUpdateApk(
  url: string,
  version: string,
  sha256?: string
): Promise<"ready" | "in_progress"> {
  const res = await plugin.downloadApk({ url, version, sha256 });
  return res.status;
}

export async function installDownloadedApk(
  version: string
): Promise<"launched" | "permission_required"> {
  const res = await plugin.installApk({ version });
  return res.status;
}

export function onApkDownloadProgress(
  listener: (progress: number) => void
): Promise<PluginListenerHandle> | null {
  if (!canUseNativeApkUpdater()) return null;
  return plugin.addListener("downloadProgress", ({ progress }) => {
    listener(progress);
  });
}
