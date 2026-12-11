package com.lexibox.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "LexiStorage")
public class LexiStorage extends Plugin {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private LexiDatabase database;

    @Override public void load() {
        database = new LexiDatabase(getContext().getApplicationContext());
    }

    @PluginMethod public void read(PluginCall call) {
        io.execute(() -> {
            try {
                call.resolve(JSObject.fromJSONObject(database.read()));
            } catch (Exception error) {
                call.reject("LexiBox could not open its database.", error);
            }
        });
    }

    @PluginMethod public void write(PluginCall call) {
        io.execute(() -> {
            try {
                Integer revision = call.getInt("revision");
                JSObject patch = call.getObject("patch");
                if (revision == null || patch == null) throw new IllegalArgumentException("Invalid database change.");
                int updated = database.write(revision, patch);
                call.resolve(new JSObject().put("revision", updated));
            } catch (Exception error) {
                call.reject(error instanceof IllegalStateException ? error.getMessage() : "LexiBox could not save this change.", error);
            }
        });
    }

    private static final int DOCUMENT_LIMIT = 25 * 1024 * 1024;

    @PluginMethod public void importDocument(PluginCall call) {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType("*/*");
        picker.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
            "text/csv", "text/comma-separated-values", "application/csv", "application/json",
            "text/plain", "application/octet-stream", "application/vnd.ms-excel"
        });
        try {
            startActivityForResult(call, picker, "importSelected");
        } catch (Exception error) {
            call.reject("Android could not open the file picker.", error);
        }
    }

    @ActivityCallback private void importSelected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent intent = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || intent == null || intent.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri uri = intent.getData();
        io.execute(() -> {
            try {
                String name = "";
                try (Cursor metadata = getContext().getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (metadata != null && metadata.moveToFirst() && !metadata.isNull(0)) name = metadata.getString(0);
                }
                try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
                    if (input == null) throw new IOException("No input stream");
                    call.resolve(new JSObject().put("name", name).put("content", readUtf8(input)).put("cancelled", false));
                }
            } catch (CharacterCodingException error) {
                call.reject("Choose a UTF-8 encoded file.", error);
            } catch (IllegalArgumentException error) {
                call.reject(error.getMessage(), error);
            } catch (Exception error) {
                call.reject("Android could not read this file.", error);
            }
        });
    }

    static String readUtf8(InputStream input) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int length;
        while ((length = input.read(buffer)) != -1) {
            if (bytes.size() + length > DOCUMENT_LIMIT) throw new IllegalArgumentException("Choose a file up to 25 MB.");
            bytes.write(buffer, 0, length);
        }
        return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
    }

    @PluginMethod public void shareDocument(PluginCall call) {
        io.execute(() -> {
            try {
                String name = call.getString("name", "lexibox.json");
                if (!name.matches("[A-Za-z0-9._-]+\\.(csv|json)")) {
                    call.reject("Invalid export file name.");
                    return;
                }
                File root = new File(getContext().getCacheDir(), "exports");
                File[] old = root.listFiles();
                if (old != null) for (File folder : old) {
                    if (folder.lastModified() > System.currentTimeMillis() - 86_400_000L) continue;
                    File[] contents = folder.listFiles();
                    if (contents != null) for (File file : contents) file.delete();
                    folder.delete();
                }
                File folder = new File(root, UUID.randomUUID().toString());
                if (!folder.mkdirs()) throw new IOException("Could not prepare export cache");
                File file = new File(folder, name);
                try (OutputStream output = new FileOutputStream(file)) {
                    output.write(call.getString("content", "").getBytes(StandardCharsets.UTF_8));
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                Intent share = new Intent(Intent.ACTION_SEND).setType(call.getString("mime", "application/json"));
                share.putExtra(Intent.EXTRA_STREAM, uri);
                share.setClipData(ClipData.newRawUri(name, uri));
                share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Activity activity = getActivity();
                activity.runOnUiThread(() -> {
                    try {
                        activity.startActivity(Intent.createChooser(share, "Share LexiBox export"));
                        call.resolve();
                    } catch (RuntimeException error) {
                        call.reject("Android could not open the share sheet.", error);
                    }
                });
            } catch (Exception error) {
                call.reject("Android could not prepare the export for sharing.", error);
            }
        });
    }

    @PluginMethod public void exportDocument(PluginCall call) {
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType(call.getString("mime", "application/json"));
        picker.putExtra(Intent.EXTRA_TITLE, call.getString("name", "lexibox.json"));
        try {
            startActivityForResult(call, picker, "documentSelected");
        } catch (Exception error) {
            call.reject("Android could not open a file picker.", error);
        }
    }

    @ActivityCallback private void documentSelected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent intent = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || intent == null || intent.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        io.execute(() -> {
            try {
                try (OutputStream output = getContext().getContentResolver().openOutputStream(intent.getData(), "wt")) {
                    if (output == null) throw new IOException("No output stream");
                    output.write(call.getString("content", "").getBytes(StandardCharsets.UTF_8));
                }
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception error) {
                call.reject("Android could not write the export.", error);
            }
        });
    }

    @Override protected void handleOnDestroy() {
        io.execute(() -> database.close());
        io.shutdown();
    }
}
