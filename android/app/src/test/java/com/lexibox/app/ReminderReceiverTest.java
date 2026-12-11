package com.lexibox.app;

import static org.junit.Assert.*;
import java.util.Calendar;
import java.util.TimeZone;
import org.junit.Test;

public class ReminderReceiverTest {
    @Test public void schedulesLocalClockTimeAcrossDaylightSaving() {
        Calendar time = Calendar.getInstance(TimeZone.getTimeZone("America/New_York"));
        time.clear();
        time.set(2026, Calendar.MARCH, 7, 20, 0);
        Calendar next = ReminderReceiver.nextReminder(time, 19, 30);
        assertEquals(8, next.get(Calendar.DAY_OF_MONTH));
        assertEquals(19, next.get(Calendar.HOUR_OF_DAY));
        assertEquals(30, next.get(Calendar.MINUTE));
        assertEquals(22 * 60 + 30, (next.getTimeInMillis() - time.getTimeInMillis()) / 60_000);
    }
}
