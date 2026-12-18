package com.efe.sportakip;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/// Yedegi Blob kullanmadan dogrudan Download klasorune JSON olarak yazar
@CapacitorPlugin(name = "BackupPlugin")
public class BackupPlugin extends Plugin {
    @PluginMethod
    public void saveJson(PluginCall call) {
        String filename = call.getString("filename", "efe-spor-yedek.json");
        String content = call.getString("content", "{}");
        try {
            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                ContentResolver r = getContext().getContentResolver();
                Uri uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) { call.reject("URI olusturulamadi"); return; }
                try (OutputStream out = r.openOutputStream(uri)) {
                    if (out == null) { call.reject("Dosya acilamadi"); return; }
                    out.write(bytes);
                    out.flush();
                }
                call.resolve(new JSObject().put("path", "Download/" + filename));
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, filename);
                try (FileOutputStream fos = new FileOutputStream(f)) { fos.write(bytes); fos.flush(); }
                call.resolve(new JSObject().put("path", f.getAbsolutePath()));
            }
        } catch (Exception e) {
            call.reject("Yedek hatasi: " + e.getMessage());
        }
    }
}
