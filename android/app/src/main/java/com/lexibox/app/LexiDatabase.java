package com.lexibox.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class LexiDatabase extends SQLiteOpenHelper {
    static final int VERSION = 3;
    static final String[] TABLES = {"entries", "collections", "reviews", "history", "study", "activity"};

    LexiDatabase(Context context) {
        this(context, "lexibox.db");
    }

    LexiDatabase(Context context, String filename) {
        super(context, filename, null, VERSION);
        setWriteAheadLoggingEnabled(true);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        createV1(db);
        onUpgrade(db, 1, VERSION);
    }

    static void createV1(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE meta (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)");
        for (String table : new String[]{"entries", "collections", "reviews", "history"}) createRecords(db, table);
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        if (from < 2 && to >= 2) {
            createRecords(db, "study");
            db.execSQL("CREATE TABLE session (id TEXT PRIMARY KEY NOT NULL CHECK (id = 'current'), payload TEXT NOT NULL)");
            db.execSQL("INSERT INTO session SELECT 'current', payload FROM meta WHERE id = 'session' AND payload != 'null'");
            db.execSQL("DELETE FROM meta WHERE id = 'session'");
        }
        if (from < 3 && to >= 3) createRecords(db, "activity");
    }

    private static void createRecords(SQLiteDatabase db, String table) {
        db.execSQL("CREATE TABLE " + table + " (seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, payload TEXT NOT NULL)");
    }

    JSONObject read() throws JSONException {
        SQLiteDatabase db = getReadableDatabase();
        db.beginTransactionNonExclusive();
        try {
            JSONObject result = new JSONObject().put("revision", revision(db));
            String settings = singleton(db, "meta", "settings");
            if (settings != null) {
                JSONObject data = new JSONObject().put("settings", new JSONObject(settings));
                String session = singleton(db, "session", "current");
                data.put("session", session == null ? JSONObject.NULL : new JSONObject(session));
                for (String table : TABLES) {
                    JSONArray records = new JSONArray();
                    try (Cursor cursor = db.query(table, new String[]{"payload"}, null, null, null, null, "seq")) {
                        while (cursor.moveToNext()) records.put(new JSONObject(cursor.getString(0)));
                    }
                    data.put(table, records);
                }
                result.put("data", data);
            }
            db.setTransactionSuccessful();
            return result;
        } finally {
            db.endTransaction();
        }
    }

    int write(int expected, JSONObject patch) throws JSONException {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransactionNonExclusive();
        try {
            int revision = revision(db);
            if (revision != expected) throw new IllegalStateException("Data changed in another instance. Reopen LexiBox.");
            JSONObject tables = patch.getJSONObject("tables");
            for (String table : TABLES) {
                if (patch.optBoolean("replace")) db.delete(table, null, null);
                JSONObject change = tables.optJSONObject(table);
                if (change == null) continue;
                JSONArray removals = change.getJSONArray("remove");
                for (int i = 0; i < removals.length(); i++) {
                    db.delete(table, "id = ?", new String[]{removals.getString(i)});
                }
                JSONArray additions = change.getJSONArray("put");
                for (int i = 0; i < additions.length(); i++) {
                    JSONObject row = additions.getJSONObject(i);
                    put(db, table, row.getString("id"), row.getJSONObject("value").toString());
                }
            }
            if (patch.has("settings")) put(db, "meta", "settings", patch.getJSONObject("settings").toString());
            if (patch.has("session")) {
                if (patch.isNull("session")) db.delete("session", "id = ?", new String[]{"current"});
                else put(db, "session", "current", patch.getJSONObject("session").toString());
            }
            put(db, "meta", "revision", Integer.toString(revision + 1));
            db.setTransactionSuccessful();
            return revision + 1;
        } finally {
            db.endTransaction();
        }
    }

    private static int revision(SQLiteDatabase db) {
        String value = singleton(db, "meta", "revision");
        return value == null ? 0 : Integer.parseInt(value);
    }

    private static String singleton(SQLiteDatabase db, String table, String id) {
        try (Cursor cursor = db.query(table, new String[]{"payload"}, "id = ?", new String[]{id}, null, null, null)) {
            return cursor.moveToFirst() ? cursor.getString(0) : null;
        }
    }

    private static void put(SQLiteDatabase db, String table, String id, String json) {
        ContentValues values = new ContentValues();
        values.put("payload", json);
        if (db.update(table, values, "id = ?", new String[]{id}) == 0) {
            values.put("id", id);
            db.insertOrThrow(table, null, values);
        }
    }
}
