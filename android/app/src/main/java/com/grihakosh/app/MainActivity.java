package com.grihakosh.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

public class MainActivity extends BridgeActivity {

    private boolean bridgesAttached = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBarsAndInsets();
        attachWebViewBridges();
    }

    @Override
    public void onStart() {
        super.onStart();
        attachWebViewBridges();
    }

    private void configureSystemBarsAndInsets() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.getDecorView().setBackgroundColor(Color.WHITE);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(Color.WHITE);
            window.setNavigationBarColor(Color.WHITE);
        }

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    private void attachWebViewBridges() {
        if (bridgesAttached || bridge == null) {
            return;
        }
        WebView webView = bridge.getWebView();
        if (webView == null) {
            return;
        }
        bridgesAttached = true;
        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);
        AndroidClipboardBridge clipboardBridge = new AndroidClipboardBridge();
        webView.addJavascriptInterface(clipboardBridge, "AndroidClipboard");
        webView.addJavascriptInterface(new AndroidSystemBridge(), "AndroidBridge");
        webView.setBackgroundColor(Color.WHITE);
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && url.startsWith("data:")) {
                handleDataUriExport(url, contentDisposition, mimetype);
            } else if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                startActivity(intent);
            }
        });
    }

    private void handleDataUriExport(String dataUrl, String contentDisposition, String mimetype) {
        try {
            int commaIndex = dataUrl.indexOf(',');
            if (commaIndex <= 5) {
                return;
            }
            String header = dataUrl.substring(5, commaIndex);
            String rawPayload = dataUrl.substring(commaIndex + 1);
            boolean isBase64 = header.contains(";base64");

            byte[] bytes = isBase64
                ? Base64.decode(rawPayload, Base64.DEFAULT)
                : URLDecoder.decode(rawPayload, StandardCharsets.UTF_8.name())
                    .getBytes(StandardCharsets.UTF_8);

            String resolvedMime = (mimetype != null && !mimetype.isEmpty())
                ? mimetype
                : "application/json";

            String guessedName = URLUtil.guessFileName(
                "grihakosh-backup.json",
                contentDisposition,
                resolvedMime
            );
            String safeName = guessedName.replaceAll("[^a-zA-Z0-9._()-]", "_");
            if (!safeName.contains(".")) {
                safeName = safeName + ".json";
            }

            File outFile = new File(getCacheDir(), safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
            }

            Uri contentUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                outFile
            );

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(resolvedMime);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeName);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(shareIntent, safeName));
        } catch (Exception ignored) {
            // Fallback silently if device cannot open share chooser
        }
    }

    private String readSystemClipboardText() {
        final String[] result = new String[] { "" };
        final CountDownLatch latch = new CountDownLatch(1);
        runOnUiThread(() -> {
            try {
                ClipboardManager clipboard =
                    (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard != null && clipboard.hasPrimaryClip()) {
                    ClipData clip = clipboard.getPrimaryClip();
                    if (clip != null && clip.getItemCount() > 0) {
                        CharSequence text = clip.getItemAt(0).coerceToText(MainActivity.this);
                        result[0] = text != null ? text.toString() : "";
                    }
                }
            } catch (Exception ignored) {
                // Return empty string if clipboard cannot be read
            } finally {
                latch.countDown();
            }
        });
        try {
            latch.await(1500, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        return result[0];
    }

    private class AndroidClipboardBridge {
        @JavascriptInterface
        public String readText() {
            return readSystemClipboardText();
        }
    }

    private class AndroidSystemBridge {
        @JavascriptInterface
        public String readClipboard() {
            return readSystemClipboardText();
        }

        @JavascriptInterface
        public boolean openExternalUrl(String url) {
            if (url == null || !url.startsWith("https://")) {
                return false;
            }
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }
}
