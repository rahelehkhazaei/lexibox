# Android device acceptance

Run this checklist on Android 13 and, when available, a device on a later Android release. Report device model, Android and WebView version, TTS engine and voice, and APK SHA-256 with the results.

- [ ] Verify the APK checksum and signature. Install and launch the app. Check the launcher icon and status/navigation bar insets in portrait and landscape.
- [ ] With airplane mode on, search the bundled dictionary in English and Russian. Add and edit an entry, check duplicate detection, and verify that the new entry appears in eligible practice sessions.
- [ ] Load Russian and German offline voices in Android’s text-to-speech settings. In airplane mode, test normal and slow pronunciation, replay, rate changes, auto-pronunciation after an answer and example sentence audio.
- [ ] Remove or disable the Russian voice and check the missing-voice message and installation button. Verify that Russian audio never falls back to English.
- [ ] In both listening modes, confirm the answer stays hidden before submission. Check Russian and English keyboard entry, focus and screen resizing, and all four rating buttons.
- [ ] Check all six modes, due/difficult/collection scopes, shuffle, missed-entry retry, pause/resume, restart, and end. Force-stop the app after submitting an answer and reopen to pending feedback.
- [ ] Complete a due review, restart the app and change the device timezone. Verify early or same-day attempts don’t advance that box. Review next due dates and study time.
- [ ] Export vocabulary and a full backup to Android’s file picker. Import valid and malformed JSON/CSV. On an empty test installation, restore the backup and compare entries, history and the saved session.
- [ ] Enable and deny notification permission, then enable and change the daily review reminder. Check delivery after reopening and rebooting. Allow for Android’s inexact scheduling.
- [ ] Check light, dark and system theme, increased font size, TalkBack labels, touch targets, and all five bottom navigation destinations.
