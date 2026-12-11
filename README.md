# LexiBox

LexiBox is an offline-first Android vocabulary trainer. It starts with 14 editable Russian words and phrases and a bundled Russian–English dictionary. German and other languages work with manually entered or imported vocabulary. The Android package ID is `com.lexibox.app`.

## Install a debug APK

Open a successful **LexiBox Android** workflow run in the repository’s **Actions** tab and download the **lexibox-apk** artifact. Extract `lexibox-debug.apk` and `SHA256SUMS.txt`.

```sh
sha256sum -c SHA256SUMS.txt
adb install -r lexibox-debug.apk
```

You can also open the APK on an Android device and allow installation from the app that opens it. Builds use Android’s debug signing. A debug APK signed on a different runner can require a clean installation. Export a full backup before uninstalling any installed build. Google Play publication is unnecessary.

## Build from source

Use Node.js 22, JDK 21, the Android SDK and an updated Android System WebView. The project targets Android 15 (API 35), with minimum API 23. Android 13 is a device acceptance target.

```sh
sdkmanager 'platform-tools' 'platforms;android-35' 'build-tools;34.0.0' 'build-tools;35.0.0'
npm ci
npm run lint
npm run typecheck
npm test
npm run android:sync
cd android
./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug
```

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk` relative to the project root. Android Studio can also open the `android/` directory after Capacitor sync. Run `npm run dev` for the frontend preview. The browser preview uses browser-local storage and doesn’t implement Android audio or reminders.

The Android workflow runs for pull requests and pushes against `main` or `master`. GitHub also exposes the workflow dispatch button after the workflow exists on the default branch. The current repository default branch is `master`.

## Practice and pronunciation

- The six modes each maintain their own schedule. Due independent recall with Good or Easy moves up one box. Hard shortens a due review’s interval while retaining its box. Again and misses reset to Box 1. Early correct practice, retries, reveals and slow listening prompts don’t advance a box.
- New entries remain unassessed until reviewed. A miss can be retried after intervening questions. A one-entry session needs a later session to supply an independent retry.
- The initial study allowance is eight minutes per language within a 45-minute overall daily limit. LexiBox counts foreground practice time and stops counting after 60 seconds without interaction.
- In **Settings → Pronunciation**, check the selected language’s voice. In Android **Text-to-speech output**, choose an engine and download that language’s offline voice data. Voice installation is managed by Android. LexiBox uses synthetic speech and prefers installed offline voices for the selected language.
- Android asks for notification permission only when enabling reminders. Reminders use inexact local-time alarms and may be delayed by battery management.

## Import, export and backups

Use **Settings → Data and backups**. The first occurrence of a spelling per language is kept, and later duplicates are reported and skipped. A vocabulary import leaves stored history intact. A full backup restores vocabulary, settings, collection membership, review history, study time and the saved session. Exported backups are plain JSON.

A minimal JSON file can contain an array of entries. External tools such as ChatGPT can produce this format. Include source information for dictionary-derived content and leave unknown fields empty.

```json
[
  {
    "language": "ru",
    "spelling": "книга",
    "stressed": "кни́га",
    "meanings": ["book"],
    "partOfSpeech": "noun",
    "gender": "feminine",
    "examples": [{"text": "Я читаю книгу.", "translation": "I’m reading a book."}],
    "contexts": [{"prompt": "Complete: Я читаю ___.", "answers": ["книгу"]}]
  }
]
```

A minimal CSV uses `language,spelling,meanings`. Separate multiple meanings with `|`. LexiBox CSV exports include every field and encode nested examples, prompts, and sources as JSON within CSV cells. Use vocabulary JSON for complete transfer between apps whenever possible.

## Release signing

Generate a dedicated release keystore with `keytool` or Android Studio. Keep the file and credentials in encrypted storage with a recoverable backup. Sign versioned builds using that same key and increment `versionCode` for future upgrades. Android Studio’s **Generate Signed Bundle / APK** or the SDK’s `zipalign` and `apksigner` tools can sign release builds locally. Use protected CI secrets and ephemeral files if automating release signing. Keep all keystores, passwords, and credentials out of Git.

## Project notes

- [Dictionary sources and licensing](docs/DICTIONARY.md)
- [Data model, migrations, and implementation report](docs/IMPLEMENTATION.md)
- [Android device acceptance checklist](docs/DEVICE-ACCEPTANCE.md)
