package io.github.crazyyorkie843.clearpathdesk;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Holds text shared into the app (e.g. a Plaud transcript) until the web app asks for it. */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {
    private static JSObject pending;
    private static final int MAX = 2 * 1024 * 1024;

    static void take(android.content.Context ctx, Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        JSObject o = new JSObject();
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        o.put("subject", subject == null ? "" : subject);
        o.put("text", text == null ? "" : text.toString());
        Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri != null) {
            String name = "";
            try (Cursor c = ctx.getContentResolver().query(uri, null, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (i >= 0) name = c.getString(i);
                }
            } catch (Exception ignored) {}
            o.put("name", name);
            String type = intent.getType() == null ? "" : intent.getType();
            if (type.startsWith("text/") || name.toLowerCase().endsWith(".txt") || name.toLowerCase().endsWith(".srt")) {
                try (InputStream in = ctx.getContentResolver().openInputStream(uri)) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192]; int n;
                    while (in != null && (n = in.read(buf)) > 0 && out.size() < MAX) out.write(buf, 0, n);
                    String body = out.toString(StandardCharsets.UTF_8.name());
                    o.put("text", (o.getString("text").isEmpty() ? "" : o.getString("text") + "\n\n") + body);
                } catch (Exception e) {
                    o.put("error", "Could not read the shared file.");
                }
            } else if (o.getString("text").isEmpty()) {
                o.put("error", "Share the transcript as text or a .txt file (Plaud: Export › TXT, or Copy).");
            }
        }
        pending = o;
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject r = new JSObject();
        if (pending != null) { r.put("share", pending); pending = null; }
        call.resolve(r);
    }
}
