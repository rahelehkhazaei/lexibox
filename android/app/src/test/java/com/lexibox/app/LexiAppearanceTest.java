package com.lexibox.app;

import static org.junit.Assert.*;
import android.content.res.Configuration;
import org.junit.Test;

public class LexiAppearanceTest {
    @Test public void explicitAppearanceOverridesSystemUiMode() {
        assertTrue(LexiAppearance.dark("dark", Configuration.UI_MODE_NIGHT_NO));
        assertFalse(LexiAppearance.dark("light", Configuration.UI_MODE_NIGHT_YES));
    }

    @Test public void systemAppearanceFollowsAndroidConfiguration() {
        assertTrue(LexiAppearance.dark("system", Configuration.UI_MODE_NIGHT_YES | Configuration.UI_MODE_TYPE_NORMAL));
        assertFalse(LexiAppearance.dark("system", Configuration.UI_MODE_NIGHT_NO | Configuration.UI_MODE_TYPE_NORMAL));
    }
}
