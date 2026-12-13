package com.lexibox.app;

import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LexiAppearance")
public class LexiAppearance extends Plugin {
    private static final String PREFERENCES = "lexibox-appearance";
    private static final String KEY = "theme";

    static String preference(Context context) {
        return context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).getString(KEY, "system");
    }

    static boolean dark(String theme, int uiMode) {
        if ("dark".equals(theme)) return true;
        if ("light".equals(theme)) return false;
        return (uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    static boolean apply(MainActivity activity, String theme, Configuration configuration) {
        boolean dark = dark(theme, configuration.uiMode);
        Window window = activity.getWindow();
        int background = ContextCompat.getColor(activity, dark ? R.color.lexibox_dark : R.color.lexibox_light);
        int bar = ContextCompat.getColor(activity, dark ? R.color.lexibox_dark_bar : R.color.lexibox_light_bar);
        View content = activity.findViewById(android.R.id.content);
        if (content != null) content.setBackgroundColor(bar);
        if (activity.getBridge() != null) activity.getBridge().getWebView().setBackgroundColor(background);
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(bar);
            window.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 ? bar : ContextCompat.getColor(activity, R.color.lexibox_dark_bar));
        }
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(true);
        }
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!dark);
        controller.setAppearanceLightNavigationBars(!dark);
        return dark;
    }

    @PluginMethod public void set(PluginCall call) {
        String theme = call.getString("theme", "system");
        if (!"light".equals(theme) && !"dark".equals(theme) && !"system".equals(theme)) {
            call.reject("Choose an available appearance.");
            return;
        }
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            activity.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().putString(KEY, theme).apply();
            boolean dark = apply(activity, theme, activity.getResources().getConfiguration());
            call.resolve(new JSObject().put("dark", dark));
        });
    }

    @Override protected void handleOnPause() {
        notifyListeners("foregroundChanged", new JSObject().put("active", false));
    }

    @Override protected void handleOnResume() {
        notifyListeners("foregroundChanged", new JSObject().put("active", true));
    }

    @Override protected void handleOnConfigurationChanged(Configuration configuration) {
        MainActivity activity = (MainActivity) getActivity();
        boolean dark = apply(activity, preference(activity), configuration);
        notifyListeners("appearanceChanged", new JSObject().put("dark", dark));
    }
}
