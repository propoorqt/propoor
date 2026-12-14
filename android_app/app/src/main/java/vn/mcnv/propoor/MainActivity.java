package vn.mcnv.propoor;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final String BASE_URL = "https://propoorqt.vn/";
    private static final String VERSION_URL = "https://propoorqt.vn/api/app/version.json";
    private static final int FILE_CHOOSER_REQ = 1001;
    private static final int PERM_REQ = 1002;
    private static final int UNKNOWN_APP_SOURCES_REQ = 1003;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private File pendingApkFile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        requestRuntimePermissions();
        setupWebView();
        webView.loadUrl(BASE_URL);
        checkForApkUpdate();
    }

    private void requestRuntimePermissions() {
        String[] perms = new String[]{
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.CAMERA
        };
        boolean need = false;
        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                need = true;
                break;
            }
        }
        if (need) {
            ActivityCompat.requestPermissions(this, perms, PERM_REQ);
        }
    }

    private void setupWebView() {
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setGeolocationEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setAllowContentAccess(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setUserAgentString(ws.getUserAgentString() + " ProPoorAndroidAPK/" + BuildConfig.VERSION_NAME);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && (url.toLowerCase().contains(".apk") || "application/vnd.android.package-archive".equalsIgnoreCase(mimetype))) {
                downloadAndInstallApk(url);
            } else if (url != null) {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith("https://propoorqt.vn") || url.startsWith("https://www.propoorqt.vn")) {
                    if (url.toLowerCase().endsWith(".apk")) {
                        downloadAndInstallApk(url);
                        return true;
                    }
                    return false;
                }
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, true, false);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQ);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        } else if (requestCode == UNKNOWN_APP_SOURCES_REQ && pendingApkFile != null && pendingApkFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                File f = pendingApkFile;
                pendingApkFile = null;
                launchApkInstaller(f);
            } else {
                Toast.makeText(this, "Vui lòng bật quyền 'Cho phép từ nguồn này' để cài bản cập nhật.", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private void checkForApkUpdate() {
        new Thread(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(VERSION_URL).openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);
                if (conn.getResponseCode() != 200) return;
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();

                JSONObject obj = new JSONObject(sb.toString());
                int remoteCode = obj.optInt("versionCode", 0);
                boolean available = obj.optBoolean("available", false);
                String vName = obj.optString("versionName", "");
                String apkUrl = obj.optString("apkUrl", "");
                String changelog = obj.optString("changelog", "");

                if (available && remoteCode > BuildConfig.VERSION_CODE && !apkUrl.isEmpty()) {
                    runOnUiThread(() -> new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Cập nhật PRO-POOR v" + vName)
                        .setMessage("Đã có phiên bản mới từ máy chủ propoorqt.vn.\n" + changelog)
                        .setPositiveButton("Cập nhật ngay", (d, w) -> downloadAndInstallApk(apkUrl))
                        .setNegativeButton("Để sau", null)
                        .show());
                }
            } catch (Exception ignored) {}
        }).start();
    }

    private void launchApkInstaller(File outFile) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            pendingApkFile = outFile;
            new AlertDialog.Builder(this)
                .setTitle("Cấp quyền cài đặt bản cập nhật")
                .setMessage("Android yêu cầu bật «Cho phép cài ứng dụng từ nguồn này» cho PRO-POOR MCNV. Bấm «Mở Cài đặt», bật công tắc rồi quay lại ứng dụng.")
                .setPositiveButton("Mở Cài đặt", (d, w) -> {
                    Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                    startActivityForResult(permIntent, UNKNOWN_APP_SOURCES_REQ);
                })
                .setNegativeButton("Đóng", null)
                .show();
            return;
        }
        Uri apkUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", outFile);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
    }

    private void downloadAndInstallApk(String apkUrl) {
        Toast.makeText(this, "Đang tải bản cập nhật APK...", Toast.LENGTH_LONG).show();
        new Thread(() -> {
            File outFile = null;
            try {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir != null && !dir.exists()) dir.mkdirs();
                outFile = new File(dir, "propoor-update.apk");
                if (outFile.exists()) outFile.delete();
                HttpURLConnection conn = (HttpURLConnection) new URL(apkUrl).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                int code = conn.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new Exception("HTTP " + code);
                }
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                }
                if (outFile.length() < 100_000) {
                    outFile.delete();
                    throw new Exception("Tệp APK tải về không hợp lệ");
                }
                final File readyFile = outFile;
                runOnUiThread(() -> launchApkInstaller(readyFile));
            } catch (Exception e) {
                if (outFile != null && outFile.exists()) outFile.delete();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Lỗi tải APK: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }).start();
    }
}
