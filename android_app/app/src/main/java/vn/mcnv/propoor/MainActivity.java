package vn.mcnv.propoor;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Parcelable;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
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
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public class MainActivity extends Activity {
    private static final String TRUSTED_HOST = "propoorqt.vn";
    private static final String BASE_URL = "https://propoorqt.vn/";
    private static final String VERSION_URL = "https://propoorqt.vn/api/app/version.json";
    private static final String FIX_CENTER_URL = "https://propoorqt.vn/api/fix-center/report";

    private static final String CRASH_PREFS_NAME = "propoor_crash_prefs";
    private static final String KEY_CRASH_STACKTRACE = "last_crash_stacktrace";
    private static final String KEY_CRASH_MESSAGE = "last_crash_message";
    private static final String KEY_CRASH_TIMESTAMP = "last_crash_timestamp";
    private static final String KEY_CRASH_VERSION = "last_crash_version";
    private static final int MAX_STACKTRACE_CHARS = 16384;

    private static final int FILE_CHOOSER_REQ = 1001;
    private static final int PERM_REQ = 1002;
    private static final int UNKNOWN_APP_SOURCES_REQ = 1003;

    private static volatile boolean crashHandlerInstalled = false;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private Uri pendingCameraPhotoUri;
    private File pendingCameraPhotoFile;
    private File pendingApkFile;
    private String lastFailedUrl = BASE_URL;
    private long lastBackPressedMs = 0L;

    @SuppressWarnings("deprecation")
    private ProgressDialog downloadProgressDialog;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        installCrashHandler();

        webView = new WebView(this);
        setContentView(webView);

        requestRuntimePermissions();
        setupWebView();
        updateWebViewCacheMode();
        webView.loadUrl(BASE_URL);

        promptPendingCrashReport();
        checkForApkUpdate();
    }

    @Override
    protected void onResume() {
        super.onResume();
        updateWebViewCacheMode();
    }

    @Override
    protected void onPause() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        dismissDownloadProgress();
        super.onDestroy();
    }

    private void installCrashHandler() {
        if (crashHandlerInstalled) return;
        crashHandlerInstalled = true;

        final Context appContext = getApplicationContext();
        final Thread.UncaughtExceptionHandler previousHandler = Thread.getDefaultUncaughtExceptionHandler();

        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            try {
                StringWriter sw = new StringWriter();
                PrintWriter pw = new PrintWriter(sw);
                throwable.printStackTrace(pw);
                pw.flush();
                String stacktrace = sw.toString();
                if (stacktrace.length() > MAX_STACKTRACE_CHARS) {
                    stacktrace = stacktrace.substring(0, MAX_STACKTRACE_CHARS);
                }

                SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
                iso.setTimeZone(TimeZone.getTimeZone("UTC"));

                SharedPreferences prefs = appContext.getSharedPreferences(CRASH_PREFS_NAME, MODE_PRIVATE);
                prefs.edit()
                        .putString(KEY_CRASH_STACKTRACE, stacktrace)
                        .putString(KEY_CRASH_MESSAGE, throwable.toString())
                        .putString(KEY_CRASH_TIMESTAMP, iso.format(new Date()))
                        .putString(KEY_CRASH_VERSION, BuildConfig.VERSION_NAME)
                        .commit();
            } catch (Exception ignored) {
                // Never mask the original crash
            }

            if (previousHandler != null) {
                previousHandler.uncaughtException(thread, throwable);
            } else {
                android.os.Process.killProcess(android.os.Process.myPid());
                System.exit(2);
            }
        });
    }

    private void promptPendingCrashReport() {
        SharedPreferences prefs = getSharedPreferences(CRASH_PREFS_NAME, MODE_PRIVATE);
        final String stacktrace = prefs.getString(KEY_CRASH_STACKTRACE, null);
        if (stacktrace == null || stacktrace.trim().isEmpty()) return;

        final String message = prefs.getString(KEY_CRASH_MESSAGE, "");
        final String timestamp = prefs.getString(KEY_CRASH_TIMESTAMP, "");
        final String version = prefs.getString(KEY_CRASH_VERSION, BuildConfig.VERSION_NAME);

        if (isFinishing() || isDestroyed()) return;

        new AlertDialog.Builder(this)
                .setTitle("Phát hiện sự cố lần trước — Gửi báo lỗi?")
                .setMessage(
                        "Ứng dụng đã gặp sự cố ở lần chạy trước. Bạn có muốn gửi báo lỗi để nhóm kỹ thuật kiểm tra không?\n\n"
                                + "Previous crash detected. Would you like to send the crash report?"
                )
                .setPositiveButton("Gửi / Send", (d, w) ->
                        sendCrashReportToFixCenter(message, stacktrace, timestamp, version))
                .setNegativeButton("Bỏ qua / Dismiss", (d, w) -> clearSavedCrash())
                .show();
    }

    private void clearSavedCrash() {
        getSharedPreferences(CRASH_PREFS_NAME, MODE_PRIVATE)
                .edit()
                .remove(KEY_CRASH_STACKTRACE)
                .remove(KEY_CRASH_MESSAGE)
                .remove(KEY_CRASH_TIMESTAMP)
                .remove(KEY_CRASH_VERSION)
                .apply();
    }

    private void sendCrashReportToFixCenter(String message, String stacktrace, String timestamp, String version) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject payload = new JSONObject();
                payload.put("source", "android_apk");
                payload.put("platform", "android");
                payload.put("app_version", version);
                payload.put("version_code", BuildConfig.VERSION_CODE);
                payload.put("android_version", Build.VERSION.RELEASE);
                payload.put("sdk_int", Build.VERSION.SDK_INT);
                payload.put("device", Build.MANUFACTURER + " " + Build.MODEL);
                payload.put("timestamp", timestamp);
                payload.put("title", "Android APK Crash v" + version);
                payload.put("message", message);
                payload.put("stacktrace", stacktrace);

                byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);

                conn = (HttpURLConnection) new URL(FIX_CENTER_URL).openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setRequestProperty("User-Agent", "ProPoorAndroidAPK/" + BuildConfig.VERSION_NAME);

                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body);
                }

                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    clearSavedCrash();
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed()) return;
                        Toast.makeText(
                                MainActivity.this,
                                "Đã gửi báo cáo sự cố / Crash report sent",
                                Toast.LENGTH_SHORT
                        ).show();
                    });
                } else {
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed()) return;
                        Toast.makeText(
                                MainActivity.this,
                                "Không thể gửi báo cáo (HTTP " + code + ")",
                                Toast.LENGTH_SHORT
                        ).show();
                    });
                }
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    Toast.makeText(
                            MainActivity.this,
                            "Không thể gửi báo cáo sự cố / Failed to send report",
                            Toast.LENGTH_SHORT
                    ).show();
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void requestRuntimePermissions() {
        List<String> perms = new ArrayList<>();
        perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        perms.add(Manifest.permission.CAMERA);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.READ_MEDIA_IMAGES);
        } else {
            perms.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        }

        List<String> missing = new ArrayList<>();
        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                missing.add(p);
            }
        }
        if (!missing.isEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toArray(new String[0]), PERM_REQ);
        }
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network activeNetwork = cm.getActiveNetwork();
        if (activeNetwork == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(activeNetwork);
        return caps != null
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
    }

    private void updateWebViewCacheMode() {
        if (webView == null) return;
        WebSettings ws = webView.getSettings();
        ws.setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
    }

    private boolean isTrustedOrigin(String origin) {
        if (origin == null || !origin.startsWith("https://propoorqt.vn")) {
            return false;
        }
        Uri uri = Uri.parse(origin);
        return "https".equalsIgnoreCase(uri.getScheme()) && TRUSTED_HOST.equalsIgnoreCase(uri.getHost());
    }

    private boolean isTrustedApkUrl(String url) {
        if (url == null || url.isEmpty()) return false;
        Uri uri = Uri.parse(url);
        return "https".equalsIgnoreCase(uri.getScheme()) && TRUSTED_HOST.equalsIgnoreCase(uri.getHost());
    }

    private void openExternalUrl(Uri uri) {
        if (uri == null) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(
                    this,
                    "Không tìm thấy ứng dụng để mở liên kết / No app found to open link",
                    Toast.LENGTH_SHORT
            ).show();
        }
    }

    private void setupWebView() {
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setGeolocationEnabled(true);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(true);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        ws.setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        ws.setUserAgentString(ws.getUserAgentString() + " ProPoorAndroidAPK/" + BuildConfig.VERSION_NAME);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        webView.addJavascriptInterface(new ProPoorNativeBridge(), "ProPoorNative");

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url == null || url.isEmpty()) return;
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            boolean isApk = url.toLowerCase(Locale.US).contains(".apk")
                    || "application/vnd.android.package-archive".equalsIgnoreCase(mimetype);
            if (isApk && "https".equalsIgnoreCase(uri.getScheme()) && TRUSTED_HOST.equalsIgnoreCase(host)) {
                downloadAndInstallApk(url, null);
            } else {
                openExternalUrl(uri);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;

                if ("propoor-action".equalsIgnoreCase(uri.getScheme())
                        && "retry".equalsIgnoreCase(uri.getHost())) {
                    updateWebViewCacheMode();
                    view.loadUrl(lastFailedUrl != null ? lastFailedUrl : BASE_URL);
                    return true;
                }

                String url = uri.toString();
                String host = uri.getHost();
                if ("https".equalsIgnoreCase(uri.getScheme())
                        && (TRUSTED_HOST.equalsIgnoreCase(host) || ("www." + TRUSTED_HOST).equalsIgnoreCase(host))) {
                    if (url.toLowerCase(Locale.US).endsWith(".apk")) {
                        if (TRUSTED_HOST.equalsIgnoreCase(host)) {
                            downloadAndInstallApk(url, null);
                        } else {
                            openExternalUrl(uri);
                        }
                        return true;
                    }
                    return false;
                }
                openExternalUrl(uri);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    Uri reqUri = request.getUrl();
                    if (reqUri != null && "https".equalsIgnoreCase(reqUri.getScheme())) {
                        String host = reqUri.getHost();
                        if (TRUSTED_HOST.equalsIgnoreCase(host) || ("www." + TRUSTED_HOST).equalsIgnoreCase(host)) {
                            lastFailedUrl = reqUri.toString();
                        }
                    }
                    view.stopLoading();
                    view.loadDataWithBaseURL(null, buildOfflineHtml(), "text/html", "UTF-8", null);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (isTrustedOrigin(origin)) {
                    callback.invoke(origin, true, false);
                } else {
                    callback.invoke(origin, false, false);
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                Uri originUri = request.getOrigin();
                String origin = originUri != null ? originUri.toString() : null;
                if (isTrustedOrigin(origin)) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                } else {
                    request.deny();
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                cleanupPendingCameraFile();
                filePathCallback = cb;

                Intent captureIntent = createCameraCaptureIntent();
                Intent contentIntent = params.createIntent();
                Intent chooserIntent = Intent.createChooser(
                        contentIntent,
                        "Chọn tệp hoặc chụp ảnh / Choose file or take photo"
                );
                if (captureIntent != null) {
                    chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Parcelable[]{captureIntent});
                }

                try {
                    startActivityForResult(chooserIntent, FILE_CHOOSER_REQ);
                } catch (ActivityNotFoundException e) {
                    cleanupPendingCameraFile();
                    filePathCallback = null;
                    Toast.makeText(
                            MainActivity.this,
                            "Không tìm thấy ứng dụng chọn tệp / No file picker found",
                            Toast.LENGTH_SHORT
                    ).show();
                    return false;
                }
                return true;
            }
        });
    }

    private class ProPoorNativeBridge {
        @JavascriptInterface
        public String captureScreen() {
            if (webView == null || isFinishing() || isDestroyed()) return "";
            final CountDownLatch latch = new CountDownLatch(1);
            final AtomicReference<String> result = new AtomicReference<>("");
            runOnUiThread(() -> {
                Bitmap bmp = null;
                try {
                    String currentUrl = webView.getUrl();
                    if (!isTrustedOrigin(currentUrl)) return;
                    int w = webView.getWidth();
                    int h = webView.getHeight();
                    if (w <= 0 || h <= 0) return;
                    float scale = Math.min(1f, 1280f / Math.max(w, h));
                    int bw = Math.max(1, Math.round(w * scale));
                    int bh = Math.max(1, Math.round(h * scale));
                    bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
                    Canvas canvas = new Canvas(bmp);
                    canvas.scale(scale, scale);
                    webView.draw(canvas);
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    bmp.compress(Bitmap.CompressFormat.JPEG, 82, baos);
                    byte[] bytes = baos.toByteArray();
                    if (bytes.length > 0 && bytes.length <= 1_400_000) {
                        result.set("data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP));
                    }
                } catch (Throwable ignored) {
                    result.set("");
                } finally {
                    if (bmp != null && !bmp.isRecycled()) {
                        bmp.recycle();
                    }
                    latch.countDown();
                }
            });
            try {
                latch.await(1500, TimeUnit.MILLISECONDS);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            return result.get();
        }
    }

    private Intent createCameraCaptureIntent() {
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
            return null;
        }
        try {
            File picturesDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            if (picturesDir == null) return null;
            if (!picturesDir.exists() && !picturesDir.mkdirs()) return null;

            String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
            File photoFile = File.createTempFile("PROPOOR_" + stamp + "_", ".jpg", picturesDir);
            Uri photoUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", photoFile);

            Intent camIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            camIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            camIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);

            pendingCameraPhotoFile = photoFile;
            pendingCameraPhotoUri = photoUri;
            return camIntent;
        } catch (Exception ignored) {
            cleanupPendingCameraFile();
            return null;
        }
    }

    private void cleanupPendingCameraFile() {
        if (pendingCameraPhotoFile != null && pendingCameraPhotoFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            pendingCameraPhotoFile.delete();
        }
        pendingCameraPhotoFile = null;
        pendingCameraPhotoUri = null;
    }

    private String buildOfflineHtml() {
        return "<!DOCTYPE html>"
                + "<html lang=\"vi\"><head><meta charset=\"UTF-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1.0\">"
                + "<title>PRO-POOR MCNV</title>"
                + "<style>"
                + "body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
                + "background:#F4F7F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1F2937;padding:24px;box-sizing:border-box;}"
                + ".card{max-width:420px;width:100%;background:#FFFFFF;border-radius:16px;padding:28px 24px;"
                + "box-shadow:0 8px 24px rgba(0,0,0,0.08);text-align:center;}"
                + ".icon{width:56px;height:56px;margin:0 auto 16px;border-radius:50%;background:#E8F5E9;"
                + "color:#1B5E20;font-size:28px;line-height:56px;font-weight:700;}"
                + "h1{margin:0 0 8px;font-size:20px;color:#1B5E20;}"
                + "h2{margin:0 0 16px;font-size:15px;font-weight:500;color:#4B5563;}"
                + "p{margin:0 0 12px;font-size:14px;line-height:1.5;color:#374151;}"
                + ".en{color:#6B7280;font-size:13px;margin-bottom:22px;}"
                + ".btn{display:inline-block;padding:12px 28px;border-radius:10px;background:#1B5E20;"
                + "color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;}"
                + ".btn:active{opacity:0.88;}"
                + "</style></head><body>"
                + "<div class=\"card\">"
                + "<div class=\"icon\">!</div>"
                + "<h1>Không có kết nối mạng</h1>"
                + "<h2>No Internet Connection</h2>"
                + "<p>Không thể kết nối tới máy chủ <strong>propoorqt.vn</strong>. Vui lòng kiểm tra Wi-Fi hoặc dữ liệu di động rồi thử lại.</p>"
                + "<p class=\"en\">Unable to reach <strong>propoorqt.vn</strong>. Please check your Wi-Fi or mobile data connection and try again.</p>"
                + "<a class=\"btn\" href=\"propoor-action://retry\">Thử lại / Retry</a>"
                + "</div></body></html>";
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK) {
                if (data == null || (data.getData() == null && data.getClipData() == null)) {
                    if (pendingCameraPhotoUri != null
                            && pendingCameraPhotoFile != null
                            && pendingCameraPhotoFile.exists()
                            && pendingCameraPhotoFile.length() > 0) {
                        results = new Uri[]{pendingCameraPhotoUri};
                        pendingCameraPhotoFile = null;
                        pendingCameraPhotoUri = null;
                    } else {
                        cleanupPendingCameraFile();
                    }
                } else {
                    cleanupPendingCameraFile();
                    ClipData clipData = data.getClipData();
                    if (clipData != null && clipData.getItemCount() > 0) {
                        results = new Uri[clipData.getItemCount()];
                        for (int i = 0; i < clipData.getItemCount(); i++) {
                            results[i] = clipData.getItemAt(i).getUri();
                        }
                    } else {
                        results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                    }
                }
            } else {
                cleanupPendingCameraFile();
            }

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
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return typeof window.__ppHandleBack==='function' ? !!window.__ppHandleBack() : false;}catch(e){return false;}})()",
                val -> {
                    if ("true".equals(val)) {
                        return;
                    }
                    // Avoid navigating back into /login when the user already has an active session
                    if (webView.canGoBack()) {
                        android.webkit.WebBackForwardList hist = webView.copyBackForwardList();
                        int idx = hist != null ? hist.getCurrentIndex() : -1;
                        String prevUrl = (idx > 0 && hist.getItemAtIndex(idx - 1) != null)
                                ? hist.getItemAtIndex(idx - 1).getUrl()
                                : "";
                        if (prevUrl != null && !prevUrl.contains("/login")) {
                            webView.goBack();
                            return;
                        }
                    }
                    long now = System.currentTimeMillis();
                    if (now - lastBackPressedMs < 2000L) {
                        try {
                            CookieManager.getInstance().flush();
                        } catch (Exception ignored) {
                        }
                        finish();
                    } else {
                        lastBackPressedMs = now;
                        Toast.makeText(
                                MainActivity.this,
                                "Vuốt hoặc bấm lần nữa để thoát PRO-POOR / Press back again to exit",
                                Toast.LENGTH_SHORT
                        ).show();
                    }
                }
        );
    }

    private void checkForApkUpdate() {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(VERSION_URL).openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);
                if (conn.getResponseCode() != 200) return;

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                }

                JSONObject obj = new JSONObject(sb.toString());
                int remoteCode = obj.optInt("versionCode", 0);
                boolean available = obj.optBoolean("available", false);
                String vName = obj.optString("versionName", "");
                String apkUrl = obj.optString("apkUrl", "").trim();
                String changelog = obj.optString("changelog", "");
                String expectedSha256 = obj.optString("sha256", "").trim();

                if (apkUrl.startsWith("/")) {
                    apkUrl = "https://" + TRUSTED_HOST + apkUrl;
                }

                if (available && remoteCode > BuildConfig.VERSION_CODE && isTrustedApkUrl(apkUrl)) {
                    final String finalApkUrl = apkUrl;
                    final String finalSha256 = expectedSha256;
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed()) return;
                        new AlertDialog.Builder(MainActivity.this)
                                .setTitle("Cập nhật phần mềm")
                                .setMessage("Có bản cập nhật mới")
                                .setPositiveButton("Cập nhật ngay", (d, w) -> downloadAndInstallApk(finalApkUrl, finalSha256))
                                .setNegativeButton("Để sau", null)
                                .show();
                    });
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void launchApkInstaller(File outFile) {
        if (isFinishing() || isDestroyed()) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            pendingApkFile = outFile;
            new AlertDialog.Builder(this)
                    .setTitle("Cấp quyền cài đặt bản cập nhật")
                    .setMessage("Android yêu cầu bật «Cho phép cài ứng dụng từ nguồn này» cho PRO-POOR MCNV. Bấm «Mở Cài đặt», bật công tắc rồi quay lại ứng dụng.")
                    .setPositiveButton("Mở Cài đặt", (d, w) -> {
                        try {
                            Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                            startActivityForResult(permIntent, UNKNOWN_APP_SOURCES_REQ);
                        } catch (ActivityNotFoundException e) {
                            Toast.makeText(this, "Không mở được Cài đặt / Cannot open Settings", Toast.LENGTH_LONG).show();
                        }
                    })
                    .setNegativeButton("Đóng", null)
                    .show();
            return;
        }
        try {
            Uri apkUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", outFile);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Không tìm thấy trình cài đặt APK / No APK installer found", Toast.LENGTH_LONG).show();
        }
    }

    @SuppressWarnings("deprecation")
    private void showDownloadProgress() {
        if (isFinishing() || isDestroyed()) return;
        dismissDownloadProgress();
        downloadProgressDialog = new ProgressDialog(this);
        downloadProgressDialog.setTitle("Đang tải bản cập nhật / Downloading Update");
        downloadProgressDialog.setMessage("Đang kết nối tới propoorqt.vn...");
        downloadProgressDialog.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        downloadProgressDialog.setIndeterminate(true);
        downloadProgressDialog.setMax(100);
        downloadProgressDialog.setCancelable(true);
        downloadProgressDialog.setCanceledOnTouchOutside(false);
        downloadProgressDialog.show();
    }

    @SuppressWarnings("deprecation")
    private void updateDownloadProgress(int percent, String message) {
        if (isFinishing() || isDestroyed() || downloadProgressDialog == null || !downloadProgressDialog.isShowing()) {
            return;
        }
        if (percent >= 0) {
            downloadProgressDialog.setIndeterminate(false);
            downloadProgressDialog.setProgress(Math.min(100, percent));
        }
        if (message != null) {
            downloadProgressDialog.setMessage(message);
        }
    }

    @SuppressWarnings("deprecation")
    private void dismissDownloadProgress() {
        if (downloadProgressDialog != null) {
            try {
                if (downloadProgressDialog.isShowing()) {
                    downloadProgressDialog.dismiss();
                }
            } catch (Exception ignored) {
            }
            downloadProgressDialog = null;
        }
    }

    private String computeFileSha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) > 0) {
                digest.update(buf, 0, n);
            }
        }
        byte[] hash = digest.digest();
        StringBuilder hex = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            hex.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return hex.toString();
    }

    private void downloadAndInstallApk(String apkUrl, String expectedSha256) {
        if (!isTrustedApkUrl(apkUrl)) {
            Toast.makeText(this, "Từ chối tải APK từ nguồn không tin cậy / Untrusted APK host", Toast.LENGTH_LONG).show();
            return;
        }

        showDownloadProgress();

        new Thread(() -> {
            File outFile = null;
            HttpURLConnection conn = null;
            try {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir != null && !dir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                }
                outFile = new File(dir, "propoor-update.apk");
                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }

                conn = (HttpURLConnection) new URL(apkUrl).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                int code = conn.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new Exception("HTTP " + code);
                }

                // Verify final URL after any redirect still belongs to propoorqt.vn over HTTPS
                URL finalUrl = conn.getURL();
                if (finalUrl == null
                        || !"https".equalsIgnoreCase(finalUrl.getProtocol())
                        || !TRUSTED_HOST.equalsIgnoreCase(finalUrl.getHost())) {
                    throw new Exception("Chuyển hướng tải APK không hợp lệ / Invalid redirect host");
                }

                long totalBytes = conn.getContentLengthLong();
                long downloadedBytes = 0;
                int lastPercent = -1;

                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        downloadedBytes += n;
                        if (totalBytes > 0) {
                            int percent = (int) ((downloadedBytes * 100L) / totalBytes);
                            if (percent != lastPercent && (percent == 100 || percent - lastPercent >= 2)) {
                                lastPercent = percent;
                                final int p = percent;
                                runOnUiThread(() -> updateDownloadProgress(p, "Đang tải APK (" + p + "%)..."));
                            }
                        }
                    }
                }

                if (outFile.length() < 100_000) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    throw new Exception("Tệp APK tải về không hợp lệ");
                }

                if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                    runOnUiThread(() -> updateDownloadProgress(100, "Đang xác thực chữ ký SHA-256..."));
                    String actualSha256 = computeFileSha256(outFile);
                    if (!actualSha256.equalsIgnoreCase(expectedSha256.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        runOnUiThread(() -> {
                            dismissDownloadProgress();
                            if (isFinishing() || isDestroyed()) return;
                            new AlertDialog.Builder(MainActivity.this)
                                    .setTitle("Xác thực APK thất bại / Checksum Mismatch")
                                    .setMessage("Tệp cài đặt tải về không khớp mã SHA-256 và đã bị xóa để đảm bảo an toàn.\n\nDownloaded APK failed SHA-256 verification and was deleted.")
                                    .setPositiveButton("Đóng / Close", null)
                                    .show();
                        });
                        return;
                    }
                }

                final File readyFile = outFile;
                runOnUiThread(() -> {
                    dismissDownloadProgress();
                    launchApkInstaller(readyFile);
                });
            } catch (Exception e) {
                if (outFile != null && outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                final String errMsg = e.getMessage();
                runOnUiThread(() -> {
                    dismissDownloadProgress();
                    if (isFinishing() || isDestroyed()) return;
                    Toast.makeText(MainActivity.this, "Lỗi tải APK: " + errMsg, Toast.LENGTH_LONG).show();
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }
}
