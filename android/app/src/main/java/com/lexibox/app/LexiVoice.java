package com.lexibox.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(name = "LexiVoice")
public class LexiVoice extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Pending> waiting = new ArrayList<>();
    private TextToSpeech engine;
    private Integer initialization;
    private boolean destroyed;
    private String speakingId;
    private PluginCall speaking;
    private final Runnable playbackTimeout = () -> {
        if (engine != null) engine.stop();
        complete(speakingId, "Android's speech engine did not finish playback.");
    };

    private interface Ready { void run(TextToSpeech tts); }
    private record Pending(PluginCall call, Ready action) {}

    private void runWhenReady(PluginCall call, Ready action) {
        main.post(() -> {
            if (destroyed) {
                call.reject("Speech is unavailable.");
            } else if (initialization != null) {
                if (initialization == TextToSpeech.SUCCESS) perform(call, action);
                else call.reject("Android could not initialize its speech engine. Check text-to-speech settings.");
            } else {
                waiting.add(new Pending(call, action));
                if (engine == null) {
                    engine = new TextToSpeech(getContext(), result -> main.post(() -> initialized(result)));
                    main.postDelayed(() -> initialized(TextToSpeech.ERROR), 10_000);
                }
            }
        });
    }

    void initialized(int result) {
        if (destroyed || initialization != null) return;
        initialization = result;
        if (result == TextToSpeech.SUCCESS) {
            engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { main.post(() -> complete(id, null)); }
                @Override public void onError(String id) { main.post(() -> complete(id, "Android could not play this pronunciation.")); }
                @Override public void onStop(String id, boolean interrupted) { main.post(() -> complete(id, null)); }
            });
        }
        for (Pending request : waiting) {
            if (result == TextToSpeech.SUCCESS) perform(request.call(), request.action());
            else request.call().reject("Android could not initialize its speech engine. Check text-to-speech settings.");
        }
        waiting.clear();
    }

    private void perform(PluginCall call, Ready action) {
        try {
            action.run(engine);
        } catch (RuntimeException error) {
            call.reject("Android’s speech engine could not complete the request.", error);
        }
    }

    static int localeScore(Locale voice, Locale requested) {
        if (voice.getLanguage().isEmpty() || !voice.getLanguage().equals(requested.getLanguage())) return -1;
        return voice.toLanguageTag().equalsIgnoreCase(requested.toLanguageTag()) ? 2 : 1;
    }

    private static Voice findVoice(TextToSpeech tts, Locale locale) {
        return bestVoice(tts.getVoices(), locale);
    }

    static Voice bestVoice(Set<Voice> voices, Locale locale) {
        if (voices == null) return null;
        Voice best = null;
        int bestScore = -1;
        for (Voice voice : voices) {
            int localeMatch = localeScore(voice.getLocale(), locale);
            if (localeMatch < 0 || (voice.getFeatures() != null
                && voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
            int score = (voice.isNetworkConnectionRequired() ? 0 : 10_000) + localeMatch * 1_000 + voice.getQuality();
            if (score > bestScore) {
                best = voice;
                bestScore = score;
            }
        }
        return best;
    }

    @PluginMethod public void status(PluginCall call) {
        runWhenReady(call, tts -> {
            Locale locale = Locale.forLanguageTag(call.getString("language", ""));
            Voice voice = findVoice(tts, locale);
            String availability = voice == null ? "missing" : voice.isNetworkConnectionRequired() ? "network" : "offline";
            call.resolve(new JSObject().put("availability", availability));
        });
    }

    @PluginMethod public void speak(PluginCall call) {
        runWhenReady(call, tts -> {
            String content = call.getString("text", "").trim();
            float rate = call.getDouble("rate", 1d).floatValue();
            Locale locale = Locale.forLanguageTag(call.getString("language", ""));
            if (content.isEmpty() || content.length() > TextToSpeech.getMaxSpeechInputLength()) {
                call.reject("The text is empty or too long for Android speech.");
                return;
            }
            Voice voice = findVoice(tts, locale);
            if (voice == null || tts.setVoice(voice) != TextToSpeech.SUCCESS) {
                call.reject("Install a matching language voice in Android’s text-to-speech settings.");
                return;
            }
            Voice selected = tts.getVoice();
            if (selected == null || localeScore(selected.getLocale(), locale) < 0) {
                call.reject("The speech engine did not select a matching language voice.");
                return;
            }
            tts.stop();
            complete(speakingId, null);
            tts.setSpeechRate(Math.max(0.35f, Math.min(1.5f, rate)));
            speakingId = UUID.randomUUID().toString();
            speaking = call;
            if (tts.speak(content, TextToSpeech.QUEUE_FLUSH, null, speakingId) == TextToSpeech.ERROR) {
                complete(speakingId, "Android could not start playback.");
            } else {
                main.postDelayed(playbackTimeout, 60_000);
            }
        });
    }

    private void complete(String id, String error) {
        if (id == null || !id.equals(speakingId) || speaking == null) return;
        PluginCall call = speaking;
        main.removeCallbacks(playbackTimeout);
        speaking = null;
        speakingId = null;
        if (error == null) call.resolve();
        else call.reject(error);
    }

    @PluginMethod public void stop(PluginCall call) {
        main.post(() -> {
            stopPlayback();
            call.resolve();
        });
    }

    private void stopPlayback() {
        if (engine != null) engine.stop();
        complete(speakingId, null);
        for (Pending request : waiting) request.call().reject("Speech was interrupted.");
        waiting.clear();
    }

    @PluginMethod public void install(PluginCall call) {
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));
                call.resolve();
            } catch (Exception missingInstaller) {
                try {
                    activity.startActivity(new Intent("com.android.settings.TTS_SETTINGS"));
                    call.resolve();
                } catch (Exception missingSettings) {
                    call.reject("Open Android Settings and search for Text-to-speech output.");
                }
            }
        });
    }

    @Override protected void handleOnPause() { main.post(this::stopPlayback); }

    @Override protected void handleOnDestroy() {
        main.post(() -> {
            destroyed = true;
            main.removeCallbacksAndMessages(null);
            stopPlayback();
            if (engine != null) engine.shutdown();
            engine = null;
        });
    }
}
