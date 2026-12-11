package com.lexibox.app;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LexiStorage.class);
        registerPlugin(LexiVoice.class);
        registerPlugin(LexiReminders.class);
        registerPlugin(LexiAppearance.class);
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        LexiAppearance.apply(this, LexiAppearance.preference(this), getResources().getConfiguration());
    }
}
