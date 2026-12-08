package io.github.yangwei251003.saybridge;

import android.app.Activity;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.widget.Toast;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;
import android.view.View;
import android.view.WindowInsets;
import java.io.ByteArrayInputStream;
import java.io.IOException;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private WebView browser;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        browser = new WebView(this);
        browser.setBackgroundColor(0xfff8f7f1);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        getWindow().setStatusBarColor(0xfff8f7f1);
        getWindow().setNavigationBarColor(0xfff8f7f1);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        if (Build.VERSION.SDK_INT >= 35) {
            browser.setOnApplyWindowInsetsListener((v, wi) -> {
                Insets edges = wi.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        browser.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!HOST.equals(uri.getHost()) || !"https".equals(uri.getScheme())) return null;
                String path = uri.getPath();
                if (path == null || !path.matches("/[a-zA-Z0-9_./-]+") || path.contains("..")) return missing();
                String name = path.substring(1);
                String mime = name.endsWith(".js") ? "text/javascript" : name.endsWith(".json") ? "application/json" :
                    name.endsWith(".css") ? "text/css" : name.endsWith(".svg") ? "image/svg+xml" :
                    name.endsWith(".png") ? "image/png" : "text/html";
                try {
                    return new WebResourceResponse(mime, mime.equals("image/png") ? null : "UTF-8",
                        200, "OK", java.util.Collections.emptyMap(), getAssets().open("web/" + name));
                } catch (IOException unavailable) {
                    android.util.Log.w("SayBridge", "Missing bundled web resource: " + name);
                    return missing();
                }
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (HOST.equals(request.getUrl().getHost()) && request.isForMainFrame())
                    android.util.Log.w("SayBridge", "Bundled page returned HTTP " + response.getStatusCode());
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equals(uri.getHost()) && "https".equals(uri.getScheme())) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(uri.getScheme())) {
                    Intent external = new Intent(Intent.ACTION_VIEW, uri);
                    try { startActivity(external); }
                    catch (ActivityNotFoundException unavailable) {
                        Toast.makeText(view.getContext(), "请安装浏览器以打开此链接。", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }
        });
        setContentView(browser);
        if (state == null || browser.restoreState(state) == null) browser.loadUrl(HOME);
    }

    private WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    @Override public void onSaveInstanceState(Bundle state) {
        browser.saveState(state);
        super.onSaveInstanceState(state);
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (browser.canGoBack()) browser.goBack(); else super.onBackPressed();
    }
    @Override public void onDestroy() {
        browser.destroy();
        super.onDestroy();
    }
}
