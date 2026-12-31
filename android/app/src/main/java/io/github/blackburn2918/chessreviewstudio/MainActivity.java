package io.github.blackburn2918.chessreviewstudio;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;

import java.util.ArrayList;
import java.util.List;

/**
 * Shows the web app, whose files are inside of this package, without a browser around it. What a browser does for a page
 * and a WebView does not is done here: choosing files, opening links to other sites, the back gesture, and starting the
 * page again after Android has ended it.
 */
public final class MainActivity extends ComponentActivity {
    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START = "https://" + HOST + "/web/index.html";
    /** The first version of Chrome's engine that knows everything the page uses. */
    private static final int OLDEST_ENGINE = 116;
    /** A page that dies again and again, even with the small engine, is not started for ever. */
    private static final int MOST_DEATHS = 3;

    private final ActivityResultLauncher<Intent> fileChooser =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> answerFiles(result.getData()));
    private ValueCallback<Uri[]> waitingForFiles;
    private FrameLayout frame;
    private WebView page;
    private boolean tooOld;
    private boolean visible;
    private int deaths;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        EdgeToEdge.enable(this);
        frame = new FrameLayout(this);
        setContentView(frame);
        colourBars(getColor(R.color.background), false);
        // The page keeps clear of the bars of the system, of a camera in the screen, and of the keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(frame, (view, insets) -> {
            Insets taken = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(taken.left, taken.top, taken.right, taken.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                goBack();
            }
        });
        tooOld = hasOldEngine();
        if (!tooOld) openPage(saved, false);
    }

    @Override
    protected void onStart() {
        super.onStart();
        visible = true;
        // Ended while the app was in the background, see onRenderProcessGone.
        if (page == null && !tooOld) openPage(null, false);
    }

    @Override
    protected void onStop() {
        visible = false;
        super.onStop();
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle state) {
        super.onSaveInstanceState(state);
        // The address says which game and which move was open.
        if (page != null) page.saveState(state);
    }

    @Override
    protected void onDestroy() {
        if (page != null) page.destroy();
        super.onDestroy();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openPage(Bundle saved, boolean killed) {
        page = new WebView(this);
        page.setBackgroundColor(getColor(R.color.background));
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        // The library and the settings of the page.
        settings.setDomStorageEnabled(true);
        // The sounds of the moves.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        page.addJavascriptInterface(new PageBridge(this, killed), "AndroidApp");
        page.setWebViewClient(new Client());
        page.setWebChromeClient(new Chooser());
        // The page before this one may have been in the middle of a review.
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        frame.addView(page);
        if (saved == null || page.restoreState(saved) == null) page.loadUrl(START);
    }

    /** Gives the bars of the system the colour of the page, and icons that can be seen on it. */
    void colourBars(int colour, boolean light) {
        frame.setBackgroundColor(colour);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), frame);
        bars.setAppearanceLightStatusBars(light);
        bars.setAppearanceLightNavigationBars(light);
    }

    /** First the window on top, then the page before this one. At the end the app only steps back, and keeps its place. */
    private void goBack() {
        if (page == null) {
            finish();
            return;
        }
        page.evaluateJavascript("globalThis.androidBack ? androidBack() : false", closed -> {
            if ("true".equals(closed) || page == null) return;
            if (page.canGoBack()) page.goBack();
            else moveTaskToBack(true);
        });
    }

    /** Hands the page the files that were chosen. It waits for an answer, also when there are none. */
    private void answerFiles(Intent result) {
        ValueCallback<Uri[]> waiting = waitingForFiles;
        waitingForFiles = null;
        if (waiting == null) return;
        List<Uri> files = new ArrayList<>();
        ClipData several = result == null ? null : result.getClipData();
        if (several != null) for (int i = 0; i < several.getItemCount(); i++) files.add(several.getItemAt(i).getUri());
        else if (result != null && result.getData() != null) files.add(result.getData());
        waiting.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
    }

    /** Says so, instead of showing an empty page, when the phone's WebView has not been updated for years. */
    private boolean hasOldEngine() {
        PackageInfo engine = WebViewCompat.getCurrentWebViewPackage(this);
        String name = engine == null || engine.versionName == null ? "" : engine.versionName;
        String number = name.split("\\.")[0];
        int version = number.matches("\\d{1,6}") ? Integer.parseInt(number) : 0;
        if (version >= OLDEST_ENGINE) return false;
        String store = "market://details?id=" + (engine == null ? "com.google.android.webview" : engine.packageName);
        new AlertDialog.Builder(this)
                .setMessage(getString(R.string.old_webview, version, OLDEST_ENGINE))
                .setPositiveButton(R.string.update, (dialog, which) -> openOutside(Uri.parse(store)))
                .setNegativeButton(R.string.close, null)
                .setOnDismissListener(dialog -> finish())
                .show();
        return true;
    }

    private void openOutside(Uri address) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, address));
        } catch (ActivityNotFoundException nobody) {
            // There is no browser on this phone, or no store.
        }
    }

    private final class Client extends WebViewClient {
        private final WebViewAssetLoader files = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(MainActivity.this))
                .build();

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return files.shouldInterceptRequest(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) return false;
            openOutside(request.getUrl());
            return true;
        }

        /** Android ends the page of an app when memory runs out. Without this, it would end the whole app. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            frame.removeView(view);
            view.destroy();
            page = null;
            answerFiles(null);
            // In the background any page can lose its memory. That says nothing about the engine, and nobody is waiting.
            if (!visible) return true;
            if (++deaths > MOST_DEATHS) return false;
            openPage(null, true);
            return true;
        }
    }

    private final class Chooser extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            answerFiles(null);
            waitingForFiles = callback;
            // Android knows no type for PGN, so all files are offered. The page checks what it gets.
            Intent choose = new Intent(Intent.ACTION_GET_CONTENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                fileChooser.launch(choose);
            } catch (ActivityNotFoundException nobody) {
                answerFiles(null);
            }
            return true;
        }
    }
}
