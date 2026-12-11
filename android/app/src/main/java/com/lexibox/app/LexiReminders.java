package com.lexibox.app;

import android.Manifest;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "LexiReminders", permissions = {
    @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class LexiReminders extends Plugin {
    @PluginMethod public void configure(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("enabled")) && Boolean.TRUE.equals(call.getBoolean("requestPermission"))
            && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "finish");
        } else finish(call);
    }

    @PermissionCallback private void finish(PluginCall call) {
        try {
            int hour = call.getInt("hour", 19);
            int minute = call.getInt("minute", 0);
            if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
                call.reject("Invalid reminder time.");
                return;
            }
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"))
                && NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
            ReminderReceiver.configure(getContext(), enabled, hour, minute);
            call.resolve(new JSObject().put("enabled", enabled));
        } catch (RuntimeException error) {
            call.reject("Android could not set the reminder.", error);
        }
    }
}
