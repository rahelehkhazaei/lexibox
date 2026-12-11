package com.lexibox.app;

import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Calendar;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String ALERT = "com.lexibox.app.DAILY_REVIEW";
    private static final String CHANNEL = "daily_reviews";

    static void configure(Context context, boolean enabled, int hour, int minute) {
        preferences(context).edit().putBoolean("enabled", enabled).putInt("hour", hour).putInt("minute", minute).apply();
        reschedule(context);
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("lexibox-reminder", Context.MODE_PRIVATE);
    }

    static Calendar nextReminder(Calendar now, int hour, int minute) {
        Calendar next = (Calendar) now.clone();
        next.set(Calendar.HOUR_OF_DAY, hour);
        next.set(Calendar.MINUTE, minute);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (!next.after(now)) {
            next = (Calendar) now.clone();
            next.add(Calendar.DATE, 1);
            next.set(Calendar.HOUR_OF_DAY, hour);
            next.set(Calendar.MINUTE, minute);
            next.set(Calendar.SECOND, 0);
            next.set(Calendar.MILLISECOND, 0);
        }
        return next;
    }

    private static void reschedule(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent alarm = PendingIntent.getBroadcast(context, 1,
            new Intent(context, ReminderReceiver.class).setAction(ALERT), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        SharedPreferences options = preferences(context);
        alarms.cancel(alarm);
        if (!options.getBoolean("enabled", false)) return;
        long at = nextReminder(Calendar.getInstance(), options.getInt("hour", 19), options.getInt("minute", 0)).getTimeInMillis();
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarm);
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (ALERT.equals(intent.getAction()) && preferences(context).getBoolean("enabled", false)
            && NotificationManagerCompat.from(context).areNotificationsEnabled()) notifyReview(context);
        reschedule(context);
    }

    @SuppressLint("MissingPermission")
    private static void notifyReview(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Daily reviews", NotificationManager.IMPORTANCE_DEFAULT));
        }
        PendingIntent open = PendingIntent.getActivity(context, 2, new Intent(context, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        manager.notify(1, new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_reminder).setContentTitle("Time for LexiBox")
            .setContentText("Ready for a vocabulary review?")
            .setAutoCancel(true).setContentIntent(open).build());
    }
}
