package com.lexibox.app;

import static org.junit.Assert.*;
import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import org.robolectric.RuntimeEnvironment;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28, manifest = Config.NONE)
public class LexiDatabaseTest {
    private final Context context = RuntimeEnvironment.getApplication();
    private final String filename = "lexibox-test.db";

    @After public void clean() { context.deleteDatabase(filename); }

    @Test public void opensVersionOneWithoutLosingVocabularyOrSession() throws Exception {
        try (SQLiteDatabase old = context.openOrCreateDatabase(filename, Context.MODE_PRIVATE, null)) {
            LexiDatabase.createV1(old);
            old.execSQL("INSERT INTO meta VALUES (?, ?)", new Object[]{"settings", "{\"language\":\"ru\"}"});
            old.execSQL("INSERT INTO meta VALUES (?, ?)", new Object[]{"session", "{\"cursor\":2}"});
            old.execSQL("INSERT INTO entries (id, payload) VALUES (?, ?)", new Object[]{"existing", "{\"id\":\"existing\"}"});
            old.setVersion(1);
        }
        try (LexiDatabase database = new LexiDatabase(context, filename)) {
            JSONObject data = database.read().getJSONObject("data");
            assertEquals(3, database.getWritableDatabase().getVersion());
            assertEquals("existing", data.getJSONArray("entries").getJSONObject(0).getString("id"));
            assertEquals(2, data.getJSONObject("session").getInt("cursor"));
            assertEquals(0, data.getJSONArray("study").length());
            assertEquals(0, data.getJSONArray("activity").length());
        }
    }

    @Test public void persistsAtomicallyAndRejectsStaleRevision() throws Exception {
        try (LexiDatabase database = new LexiDatabase(context, filename)) {
            JSONObject seed = new JSONObject("{\"settings\":{},\"tables\":{},\"session\":{\"cursor\":4}}");
            assertEquals(1, database.write(0, seed));
            JSONObject broken = new JSONObject("""
                {"tables":{"entries":{"put":[{"id":"one","value":{"id":"one"}}],"remove":[]},"study":{"put":[{"id":"bad"}],"remove":[]}}}
                """);
            assertThrows(org.json.JSONException.class, () -> database.write(1, broken));
            assertThrows(IllegalStateException.class, () -> database.write(0, seed));
            assertEquals(0, database.read().getJSONObject("data").getJSONArray("entries").length());
            assertEquals(1, database.read().getInt("revision"));
        }
        try (LexiDatabase database = new LexiDatabase(context, filename)) {
            assertEquals(4, database.read().getJSONObject("data").getJSONObject("session").getInt("cursor"));
        }
    }

    @Test public void replacementClearsRecordsAndRollsBackOnFailure() throws Exception {
        try (LexiDatabase database = new LexiDatabase(context, filename)) {
            JSONObject before = new JSONObject("""
                {"settings":{"theme":"dark"},"session":{"cursor":1},"tables":{
                  "entries":{"put":[{"id":"word","value":{"id":"word"}}],"remove":[]},
                  "history":{"put":[{"id":"attempt","value":{"id":"attempt"}}],"remove":[]}
                }}
                """);
            database.write(0, before);
            JSONObject bad = new JSONObject("""
                {"replace":true,"tables":{"reviews":{"put":[{"id":"broken"}],"remove":[]}}}
                """);
            assertThrows(org.json.JSONException.class, () -> database.write(1, bad));
            JSONObject intact = database.read().getJSONObject("data");
            assertEquals(1, intact.getJSONArray("entries").length());
            assertEquals(1, intact.getJSONArray("history").length());
            assertEquals("dark", intact.getJSONObject("settings").getString("theme"));

            JSONObject replacement = new JSONObject("""
                {"replace":true,"settings":{"theme":"light"},"session":null,"tables":{
                  "entries":{"put":[{"id":"new","value":{"id":"new"}}],"remove":[]}
                }}
                """);
            assertEquals(2, database.write(1, replacement));
            JSONObject restored = database.read().getJSONObject("data");
            assertEquals("new", restored.getJSONArray("entries").getJSONObject(0).getString("id"));
            assertEquals(0, restored.getJSONArray("history").length());
            assertEquals("light", restored.getJSONObject("settings").getString("theme"));
            assertTrue(restored.isNull("session"));
        }
    }
}
