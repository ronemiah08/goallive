package com.goallive.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/**
 * GoalLive Universal Native Android App (API 21 - API 35, Universal CPU ABI)
 *
 * Features:
 * - Zero external native library crash risk (works on all Android phones, tablets & TVs)
 * - Hardware-accelerated WebView with live SSE scores, HLS Live TV, and persistent login cookies
 * - Fullscreen landscape video support (onShowCustomView / onHideCustomView)
 * - Native file chooser for profile avatar & media uploads
 * - Edge-to-edge WindowInsets safe-area support (notches, punch-holes, Android 15 gesture bars)
 * - Smooth animated Midnight Navy splash overlay & graceful offline recovery page
 * - Smart hardware/gesture Back navigation with double-back-to-exit protection
 */
public class MainActivity extends Activity {

    private static final String APP_URL =
            "https://ais-pre-dsjihhyfhedjiiecfkzxgc-24950273781.asia-southeast1.run.app/";
    private static final String APP_HOST =
            "ais-pre-dsjihhyfhedjiiecfkzxgc-24950273781.asia-southeast1.run.app";
    private static final String APP_VERSION = "1.0.0";
    private static final int FILE_CHOOSER_REQUEST_CODE = 10042;
    private static final int COLOR_DARK_BG = 0xFF0B1220;
    private static final int COLOR_LIGHT_BG = 0xFFF8FAFC;
    private static final int COLOR_EMERALD = 0xFF22C55E;

    private FrameLayout rootContainer;
    private FrameLayout contentContainer;
    private WebView webView;
    private LinearLayout splashOverlay;
    private ProgressBar topProgressBar;
    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    private ValueCallback<Uri[]> filePathCallback;
    private boolean splashDismissed = false;
    private boolean showingOffline = false;
    private String lastRequestedUrl = APP_URL;
    private long lastBackPressMs = 0L;

    private final Handler uiHandler = new Handler(Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        configureSystemBars(true);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(COLOR_DARK_BG);
        rootContainer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        contentContainer = new FrameLayout(this);
        contentContainer.setBackgroundColor(COLOR_DARK_BG);
        contentContainer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Handle Android 11-15+ edge-to-edge system bar, display cutout & IME insets safely
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
            contentContainer.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    if (customFullscreenView != null) {
                        v.setPadding(0, 0, 0, 0);
                        return insets;
                    }
                    int left = 0;
                    int top = 0;
                    int right = 0;
                    int bottom = 0;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        android.graphics.Insets sys = insets.getInsets(
                                WindowInsets.Type.systemBars()
                                        | WindowInsets.Type.displayCutout()
                                        | WindowInsets.Type.ime()
                        );
                        left = sys.left;
                        top = sys.top;
                        right = sys.right;
                        bottom = sys.bottom;
                    } else {
                        left = insets.getSystemWindowInsetLeft();
                        top = insets.getSystemWindowInsetTop();
                        right = insets.getSystemWindowInsetRight();
                        bottom = insets.getSystemWindowInsetBottom();
                    }
                    v.setPadding(left, top, right, bottom);
                    return insets;
                }
            });
        }

        // 1. Configure WebView
        webView = new WebView(this);
        webView.setBackgroundColor(COLOR_DARK_BG);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(false);
        }

        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null && !defaultUa.contains("GoalLiveAPK")) {
            settings.setUserAgentString(defaultUa + " GoalLiveAPK/" + APP_VERSION);
        }

        // Enable persistent session cookies
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        webView.addJavascriptInterface(new GoalLiveJsBridge(), "GoalLiveNative");
        webView.setWebViewClient(new GoalLiveWebViewClient());
        webView.setWebChromeClient(new GoalLiveWebChromeClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                openExternalUrl(url);
            }
        });

        contentContainer.addView(webView);

        // 2. Slim top emerald loading indicator
        topProgressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        topProgressBar.setMax(100);
        topProgressBar.setVisibility(View.GONE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            topProgressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(COLOR_EMERALD));
        }
        int barHeight = dpToPx(3);
        FrameLayout.LayoutParams progressLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                barHeight
        );
        progressLp.gravity = Gravity.TOP;
        contentContainer.addView(topProgressBar, progressLp);

        // 3. Native Splash Overlay while initial page boots
        splashOverlay = buildSplashOverlay();
        contentContainer.addView(splashOverlay);

        // 4. Fullscreen Video Overlay Container
        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.setVisibility(View.GONE);
        fullscreenContainer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        rootContainer.addView(contentContainer);
        rootContainer.addView(fullscreenContainer);
        setContentView(rootContainer);

        // Android 13+ predictive back support
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new android.window.OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            handleBackNavigation();
                        }
                    }
            );
        }

        // Load initial URL (or deep link intent if launched via URL)
        String startUrl = resolveLaunchUrl(getIntent());
        lastRequestedUrl = startUrl;
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
            dismissSplashDelayed(500);
        } else if (!isNetworkConnected()) {
            showOfflinePage();
        } else {
            webView.loadUrl(startUrl);
            // Failsafe splash dismissal after 6s even on very slow mobile connections
            dismissSplashDelayed(6000);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String url = resolveLaunchUrl(intent);
        if (url != null && webView != null && !url.equals(webView.getUrl())) {
            lastRequestedUrl = url;
            webView.loadUrl(url);
        }
    }

    private String resolveLaunchUrl(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            Uri data = intent.getData();
            if (data != null && APP_HOST.equalsIgnoreCase(data.getHost())) {
                return data.toString();
            }
        }
        return APP_URL;
    }

    private LinearLayout buildSplashOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(COLOR_DARK_BG);
        layout.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        ImageView logo = new ImageView(this);
        int iconSize = dpToPx(88);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(iconSize, iconSize);
        logo.setLayoutParams(iconLp);
        logo.setImageResource(R.drawable.splash_logo);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        layout.addView(logo);

        TextView title = new TextView(this);
        title.setText("GoalLive");
        title.setTextColor(Color.WHITE);
        title.setTextSize(26f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = dpToPx(16);
        layout.addView(title, titleLp);

        TextView subtitle = new TextView(this);
        subtitle.setText("Live Football Scores · Real-Time Stats · Live TV");
        subtitle.setTextColor(0xFF94A3B8);
        subtitle.setTextSize(13f);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = dpToPx(6);
        layout.addView(subtitle, subLp);

        ProgressBar spinner = new ProgressBar(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            spinner.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(COLOR_EMERALD));
        }
        LinearLayout.LayoutParams spinLp = new LinearLayout.LayoutParams(dpToPx(34), dpToPx(34));
        spinLp.topMargin = dpToPx(28);
        layout.addView(spinner, spinLp);

        return layout;
    }

    private void dismissSplash() {
        if (splashDismissed || splashOverlay == null) return;
        splashDismissed = true;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(260)
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        if (splashOverlay != null) {
                            splashOverlay.setVisibility(View.GONE);
                        }
                    }
                })
                .start();
    }

    private void dismissSplashDelayed(long delayMs) {
        uiHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                dismissSplash();
            }
        }, delayMs);
    }

    private void showOfflinePage() {
        showingOffline = true;
        dismissSplash();
        if (webView != null) {
            webView.loadUrl("file:///android_asset/offline.html");
        }
    }

    private boolean isNetworkConnected() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            NetworkInfo info = cm.getActiveNetworkInfo();
            return info != null && info.isConnected();
        } catch (Throwable ignored) {
            return true;
        }
    }

    private void configureSystemBars(final boolean dark) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Window window = getWindow();
                if (window == null) return;
                int bgColor = dark ? COLOR_DARK_BG : COLOR_LIGHT_BG;
                if (rootContainer != null) rootContainer.setBackgroundColor(bgColor);
                if (contentContainer != null) contentContainer.setBackgroundColor(bgColor);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                    window.setStatusBarColor(bgColor);
                    window.setNavigationBarColor(bgColor);
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowInsetsController controller = window.getInsetsController();
                    if (controller != null) {
                        int lightFlags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        controller.setSystemBarsAppearance(dark ? 0 : lightFlags, lightFlags);
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    View decor = window.getDecorView();
                    int flags = decor.getSystemUiVisibility();
                    if (dark) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    } else {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    }
                    decor.setSystemUiVisibility(flags);
                }
            }
        });
    }

    private void openExternalUrl(String url) {
        if (url == null || url.trim().isEmpty()) return;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "No app installed to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    private void handleBackNavigation() {
        if (customFullscreenView != null) {
            exitFullscreenVideo();
            return;
        }
        if (showingOffline) {
            finish();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000L) {
            finish();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Press back again to exit GoalLive", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onBackPressed() {
        handleBackNavigation();
    }

    private void exitFullscreenVideo() {
        if (customFullscreenView == null) return;
        fullscreenContainer.removeView(customFullscreenView);
        fullscreenContainer.setVisibility(View.GONE);
        customFullscreenView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH && contentContainer != null) {
            contentContainer.requestApplyInsets();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                String dataString = data.getDataString();
                if (dataString != null) {
                    results = new Uri[]{Uri.parse(dataString)};
                } else if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.onPause();
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                CookieManager.getInstance().flush();
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) parent.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }

    /**
     * Native JS bridge exposed as window.GoalLiveNative inside the web app.
     */
    private class GoalLiveJsBridge {
        @JavascriptInterface
        public boolean isApk() {
            return true;
        }

        @JavascriptInterface
        public String getVersion() {
            return APP_VERSION;
        }

        @JavascriptInterface
        public void setStatusBarTheme(boolean isDark) {
            configureSystemBars(isDark);
        }

        @JavascriptInterface
        public void retryConnection() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    showingOffline = false;
                    if (webView != null) {
                        webView.loadUrl(lastRequestedUrl != null ? lastRequestedUrl : APP_URL);
                    }
                }
            });
        }
    }

    private class GoalLiveWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && request != null) {
                return handleUrlNavigation(request.getUrl());
            }
            return false;
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUrlNavigation(Uri.parse(url));
        }

        private boolean handleUrlNavigation(Uri uri) {
            if (uri == null) return false;
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

            if ("file".equals(scheme)) {
                return false;
            }
            if ("http".equals(scheme) || "https".equals(scheme)) {
                if (host.equals(APP_HOST) || host.endsWith(".run.app") || host.equals("localhost")) {
                    lastRequestedUrl = uri.toString();
                    return false;
                }
                openExternalUrl(uri.toString());
                return true;
            }
            // Handle mailto:, tel:, whatsapp:, intent:, etc.
            openExternalUrl(uri.toString());
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            if (url != null && !url.startsWith("file://")) {
                showingOffline = false;
                if (topProgressBar != null && splashDismissed) {
                    topProgressBar.setVisibility(View.VISIBLE);
                    topProgressBar.setProgress(15);
                }
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (topProgressBar != null) {
                topProgressBar.setVisibility(View.GONE);
            }
            dismissSplash();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                showOfflinePage();
            }
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                showOfflinePage();
            }
        }
    }

    private class GoalLiveWebChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (topProgressBar != null && splashDismissed) {
                if (newProgress < 100) {
                    topProgressBar.setVisibility(View.VISIBLE);
                    topProgressBar.setProgress(newProgress);
                } else {
                    topProgressBar.setVisibility(View.GONE);
                }
            }
            if (newProgress >= 80 && !splashDismissed) {
                dismissSplashDelayed(200);
            }
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (customFullscreenView != null) {
                callback.onCustomViewHidden();
                return;
            }
            customFullscreenView = view;
            customViewCallback = callback;
            fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));
            fullscreenContainer.setVisibility(View.VISIBLE);
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        }

        @Override
        public void onHideCustomView() {
            exitFullscreenVideo();
        }

        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                         FileChooserParams fileChooserParams) {
            if (MainActivity.this.filePathCallback != null) {
                MainActivity.this.filePathCallback.onReceiveValue(null);
            }
            MainActivity.this.filePathCallback = filePathCallback;
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && fileChooserParams != null) {
                    intent = fileChooserParams.createIntent();
                } else {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                startActivityForResult(Intent.createChooser(intent, "Select File"), FILE_CHOOSER_REQUEST_CODE);
                return true;
            } catch (ActivityNotFoundException e) {
                MainActivity.this.filePathCallback = null;
                return false;
            }
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && request != null) {
                try {
                    request.grant(request.getResources());
                } catch (Throwable ignored) {
                    request.deny();
                }
            }
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show();
            result.confirm();
            return true;
        }
    }
}
