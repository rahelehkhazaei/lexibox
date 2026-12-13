package com.lexibox.app;

import static org.junit.Assert.*;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import org.robolectric.Shadows;
import android.speech.tts.Voice;
import java.util.Locale;
import java.util.Set;
import java.util.Collections;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28, manifest = Config.NONE)
public class LexiVoiceTest {
    @Test public void matchesLanguageAndRejectsEnglishFallback() {
        assertEquals(-1, LexiVoice.localeScore(Locale.US, Locale.forLanguageTag("ru")));
        assertEquals(1, LexiVoice.localeScore(Locale.forLanguageTag("ru-RU"), Locale.forLanguageTag("ru")));
        assertEquals(2, LexiVoice.localeScore(Locale.GERMAN, Locale.GERMAN));
    }

    @Test public void prefersInstalledOfflineVoiceAndHandlesMissingVoices() {
        Voice english = voice("en-US", false, Collections.emptySet());
        Voice unavailable = voice("ru-RU", false, Set.of(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
        Voice network = voice("ru-RU", true, Collections.emptySet());
        Voice offline = voice("ru", false, Collections.emptySet());
        Locale russian = Locale.forLanguageTag("ru-RU");
        assertNull(LexiVoice.bestVoice(Set.of(english, unavailable), russian));
        assertNull(LexiVoice.bestVoice(null, russian));
        assertEquals(network, LexiVoice.bestVoice(Set.of(english, unavailable, network), russian));
        assertEquals(offline, LexiVoice.bestVoice(Set.of(english, unavailable, network, offline), russian));
    }

    @Test public void initialEngineFailureReturnsAnActionableError() {
        LexiVoice plugin = new LexiVoice();
        plugin.initialized(TextToSpeech.ERROR);
        VoiceStatusCall call = new VoiceStatusCall();
        plugin.status(call);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        assertNotNull(call.error);
        assertTrue(call.error.contains("text-to-speech settings"));
    }

    private static class VoiceStatusCall extends PluginCall {
        String error;

        VoiceStatusCall() {
            super(null, "LexiVoice", "test", "status", new JSObject().put("language", "ru"));
        }

        @Override public void reject(String message) { error = message; }
    }

    private Voice voice(String tag, boolean network, Set<String> features) {
        return new Voice(tag, Locale.forLanguageTag(tag), Voice.QUALITY_NORMAL, Voice.LATENCY_NORMAL, network, features);
    }
}
