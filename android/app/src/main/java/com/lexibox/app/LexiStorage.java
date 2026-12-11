package com.lexibox.app;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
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
