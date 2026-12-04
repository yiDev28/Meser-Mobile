package com.meser.mobile;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
  private static final String ALLOWED_PREFIX = "https://meser-updates.yiduard.dev/meser-mobile/";
  private final ExecutorService executor = Executors.newSingleThreadExecutor();
  private volatile boolean downloading = false;

  private File getUpdatesDir() {
    File dir = new File(getContext().getCacheDir(), "updates");
    if (!dir.exists()) {
      //noinspection ResultOfMethodCallIgnored
      dir.mkdirs();
    }
    return dir;
  }

  private File getApkFile(String version) {
    String safeVersion = version.replaceAll("[^a-zA-Z0-9._-]", "");
    return new File(getUpdatesDir(), "meser-mobile-" + safeVersion + ".apk");
  }

  private String computeSha256(File file) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
      byte[] buf = new byte[16384];
      int n;
      while ((n = in.read(buf)) != -1) {
        digest.update(buf, 0, n);
      }
    }
    return toHex(digest.digest());
  }

  private static String toHex(byte[] bytes) {
    StringBuilder sb = new StringBuilder(bytes.length * 2);
    for (byte b : bytes) {
      sb.append(String.format(Locale.US, "%02x", b));
    }
    return sb.toString();
  }

  private boolean isValidCachedApk(File apkFile, String expectedSha256) {
    if (!apkFile.exists() || apkFile.length() == 0) return false;
    if (expectedSha256 == null || expectedSha256.isEmpty()) return true;
    try {
      return expectedSha256.equalsIgnoreCase(computeSha256(apkFile));
    } catch (Exception ignored) {
      return false;
    }
  }

  private void cleanupOldApks(File keepFile) {
    File[] files = getUpdatesDir().listFiles();
    if (files == null) return;
    for (File f : files) {
      if (!f.getName().equals(keepFile.getName())) {
        //noinspection ResultOfMethodCallIgnored
        f.delete();
      }
    }
  }

  @PluginMethod
  public void isApkReady(PluginCall call) {
    String version = call.getString("version", "");
    String sha256 = call.getString("sha256", "");
    if (version == null || version.isEmpty()) {
      JSObject res = new JSObject();
      res.put("ready", false);
      call.resolve(res);
      return;
    }
    executor.execute(() -> {
      File apkFile = getApkFile(version);
      boolean ready = isValidCachedApk(apkFile, sha256);
      JSObject res = new JSObject();
      res.put("ready", ready);
      call.resolve(res);
    });
  }

  @PluginMethod
  public void downloadApk(PluginCall call) {
    String urlStr = call.getString("url", "");
    String version = call.getString("version", "");
    String expectedSha256 = call.getString("sha256", "");

    if (urlStr == null || !urlStr.startsWith(ALLOWED_PREFIX) || version == null || version.isEmpty()) {
      call.reject("URL o versión de actualización inválida");
      return;
    }

    if (downloading) {
      JSObject res = new JSObject();
      res.put("status", "in_progress");
      call.resolve(res);
      return;
    }

    downloading = true;
    executor.execute(() -> {
      HttpURLConnection conn = null;
      File targetFile = getApkFile(version);
      File partFile = new File(getUpdatesDir(), targetFile.getName() + ".part");
      try {
        if (isValidCachedApk(targetFile, expectedSha256)) {
          cleanupOldApks(targetFile);
          JSObject res = new JSObject();
          res.put("status", "ready");
          res.put("fileName", targetFile.getName());
          call.resolve(res);
          return;
        }

        if (partFile.exists()) {
          //noinspection ResultOfMethodCallIgnored
          partFile.delete();
        }

        URL url = new URL(urlStr);
        conn = (HttpURLConnection) url.openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(30000);
        conn.setInstanceFollowRedirects(true);
        conn.connect();

        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
          throw new Exception("HTTP " + code);
        }

        long totalBytes = conn.getContentLengthLong();
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long downloaded = 0;
        int lastPercent = -1;

        try (
          InputStream in = new BufferedInputStream(conn.getInputStream());
          FileOutputStream out = new FileOutputStream(partFile)
        ) {
          byte[] buf = new byte[16384];
          int n;
          while ((n = in.read(buf)) != -1) {
            out.write(buf, 0, n);
            digest.update(buf, 0, n);
            downloaded += n;
            if (totalBytes > 0) {
              int percent = (int) Math.min(100, (downloaded * 100) / totalBytes);
              if (percent != lastPercent && (percent - lastPercent >= 2 || percent == 100)) {
                lastPercent = percent;
                JSObject progress = new JSObject();
                progress.put("progress", percent);
                notifyListeners("downloadProgress", progress);
              }
            }
          }
          out.flush();
        }

        String actualSha256 = toHex(digest.digest());
        if (expectedSha256 != null && !expectedSha256.isEmpty() && !expectedSha256.equalsIgnoreCase(actualSha256)) {
          //noinspection ResultOfMethodCallIgnored
          partFile.delete();
          throw new Exception("Error de integridad SHA-256 del APK descargado");
        }

        if (targetFile.exists()) {
          //noinspection ResultOfMethodCallIgnored
          targetFile.delete();
        }
        if (!partFile.renameTo(targetFile)) {
          throw new Exception("No se pudo guardar el APK descargado");
        }
        cleanupOldApks(targetFile);

        JSObject res = new JSObject();
        res.put("status", "ready");
        res.put("fileName", targetFile.getName());
        call.resolve(res);
      } catch (Exception e) {
        if (partFile.exists()) {
          //noinspection ResultOfMethodCallIgnored
          partFile.delete();
        }
        call.reject("No se pudo descargar la actualización: " + e.getMessage());
      } finally {
        downloading = false;
        if (conn != null) conn.disconnect();
      }
    });
  }

  @PluginMethod
  public void installApk(PluginCall call) {
    String version = call.getString("version", "");
    if (version == null || version.isEmpty()) {
      call.reject("Versión inválida");
      return;
    }

    File apkFile = getApkFile(version);
    if (!apkFile.exists()) {
      call.reject("El instalador aún no está descargado");
      return;
    }

    Context context = getContext();
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.getPackageManager().canRequestPackageInstalls()) {
      Intent settingsIntent = new Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:" + context.getPackageName())
      );
      settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      context.startActivity(settingsIntent);

      JSObject res = new JSObject();
      res.put("status", "permission_required");
      call.resolve(res);
      return;
    }

    try {
      Uri apkUri = FileProvider.getUriForFile(
        context,
        context.getPackageName() + ".fileprovider",
        apkFile
      );
      Intent installIntent = new Intent(Intent.ACTION_VIEW);
      installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
      installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
      context.startActivity(installIntent);

      JSObject res = new JSObject();
      res.put("status", "launched");
      call.resolve(res);
    } catch (Exception e) {
      call.reject("No se pudo abrir el instalador de Android: " + e.getMessage());
    }
  }
}
