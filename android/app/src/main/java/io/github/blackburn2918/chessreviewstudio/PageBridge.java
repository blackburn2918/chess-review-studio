package io.github.blackburn2918.chessreviewstudio;

import android.app.ActivityManager;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * What the page can ask of Android, under the name AndroidApp. The interface of the same name in src/state/device.ts is the
 * other side. Android calls these methods on a thread of their own, and an exception in one of them becomes an error in
 * the page.
 */
final class PageBridge {
    private final MainActivity activity;
    private final boolean killed;
    private File file;
    private String type;
    private OutputStream out;

    PageBridge(MainActivity activity, boolean killed) {
        this.activity = activity;
        this.killed = killed;
    }

    @JavascriptInterface
    public int memoryMb() {
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        activity.getSystemService(ActivityManager.class).getMemoryInfo(memory);
        return (int) (memory.totalMem >> 20);
    }

    /** Whether Android has ended the page before this one while it was in use. */
    @JavascriptInterface
    public boolean wasKilled() {
        return killed;
    }

    @JavascriptInterface
    public void keepAwake(boolean on) {
        int flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        activity.runOnUiThread(() -> activity.getWindow().setFlags(on ? flag : 0, flag));
    }

    @JavascriptInterface
    public void colourBars(String colour, boolean light) {
        int value = Color.parseColor(colour);
        activity.runOnUiThread(() -> activity.colourBars(value, light));
    }

    @JavascriptInterface
    public synchronized void shareStart(String name, String type) throws IOException {
        File folder = new File(activity.getCacheDir(), "shared");
        // What was shared before has been read by now.
        File[] old = folder.listFiles();
        if (old != null) for (File each : old) each.delete();
        folder.mkdirs();
        this.type = type;
        // Only a name, never a path.
        file = new File(folder, new File(name).getName());
        out = new FileOutputStream(file);
    }

    @JavascriptInterface
    public synchronized void sharePart(String base64) throws IOException {
        out.write(Base64.decode(base64, Base64.DEFAULT));
    }

    @JavascriptInterface
    public synchronized void shareEnd() throws IOException {
        out.close();
        Uri address = FileProvider.getUriForFile(activity, activity.getPackageName() + ".files", file);
        Intent send = new Intent(Intent.ACTION_SEND)
                .setType(type)
                .putExtra(Intent.EXTRA_STREAM, address)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(null, address));
        activity.startActivity(Intent.createChooser(send, null));
    }
}
