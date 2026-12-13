# Android device acceptance

Run this checklist on Android 13 and, when available, a device on a later Android release. Report device model, Android and WebView version, TTS engine and voice, and APK SHA-256 with the results.

- [ ] Verify the APK checksum and signature. Install and launch the app. Check the launcher icon and status/navigation bar insets in portrait and landscape.
- [ ] With airplane mode on, search the bundled dictionary in English and Russian. Add and edit an entry, check duplicate detection, and verify that the new entry appears in eligible practice sessions.
- [ ] Search for «книгами» and «работаю» and check that the results identify their headwords. Open «род», check its four senses and examples, and tap «го́роде» in the family example. Verify that «го́род» opens with its grammatical form and can be saved from the popup.
- [ ] Switch to German from the top bar. With airplane mode on, search for “house”, “Bücher”, “Haeuser”, and “gegangen”. Open and save a result, check the German IPA and bilingual example, and practise the saved word. Switch back to Russian and confirm the two saved libraries and schedules remain separate.
- [ ] Save «книга», «читать» and «любить», then look up «интересный». Check that a suitable example includes their inflected forms. In an active review, type an unsubmitted answer, open the dictionary, and return to check that the draft survives.
- [ ] Load Russian and German offline voices in Android’s text-to-speech settings. In airplane mode, test normal and slow pronunciation, replay, rate changes, auto-pronunciation after an answer and example sentence audio.
- [ ] Remove or disable the Russian voice and check the missing-voice message and installation button. Verify that Russian audio never falls back to English.
- [ ] In both listening modes, confirm the answer stays hidden before submission. Check Russian and English keyboard entry, focus and screen resizing, and all four rating buttons.
- [ ] Check all six modes, due/difficult/collection scopes, shuffle, missed-entry retry, pause/resume, restart, and end. Force-stop the app after submitting an answer and reopen to pending feedback.
- [ ] Complete a due review, restart the app and change the device timezone. Verify early or same-day attempts don’t advance that box. Review next due dates and study time.
- [ ] Check that Activity counts time in Dictionary and Practice, stops while the app is backgrounded or the screen is locked, and retains recorded time after restarting. Check that reviews continue without a daily time goal.
- [ ] Export vocabulary and a full backup to Android’s file picker. Import valid and malformed JSON/CSV. On an empty test installation, restore the backup and compare entries, history and the saved session.
- [ ] Enable and deny notification permission, then enable and change the daily review reminder. Check delivery after reopening and rebooting. Allow for Android’s inexact scheduling.
- [ ] On a clean install, verify the library starts empty and offers Add Word, Import Words and Download Import Template. On a debug build with the same signing key, upgrade a v0.1 installation containing modified and studied starter entries and check that reviewed data survives.
- [ ] Check Light, Dark and System default on all screens and dialogs, including status and navigation bars. Restart with each explicit theme, then change Android’s dark theme while System default is selected. Check increased font size, TalkBack labels, touch targets, and all five bottom navigation destinations.
- [ ] Import Cyrillic CSV and JSON through Android’s file picker and paste a tab-delimited list. Cancel a preview, then import duplicate and invalid rows with each duplicate action. Compare the summary counts and persisted schedules.
- [ ] In Saved, open Filters and filter by category, tag, and box. Open More vocabulary actions and select or export entries as CSV or JSON. Test Android sharing, then try canceling and confirming a bulk deletion. Merge the exported backup and confirm a replacement after inspecting its preview.
