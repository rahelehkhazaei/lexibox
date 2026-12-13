# LexiBox

LexiBox is an offline-first Android vocabulary trainer with a bundled Russian–English dictionary. A new installation starts with an empty library. Add words, import an existing list, or download a template from **Vocabulary**. German and other languages work with manually entered or imported vocabulary. The Android package ID is `com.lexibox.app`.

## Install a debug APK

Open a successful **LexiBox Android** workflow run in the repository’s **Actions** tab and download the **lexibox-apk** artifact. Extract `lexibox-debug.apk` and `SHA256SUMS.txt`.

```sh
sha256sum -c SHA256SUMS.txt
adb install -r lexibox-debug.apk
```

You can also open the APK on an Android device and allow installation from the app that opens it. Builds use Android’s debug signing. Android accepts an in-place update when the APK uses the same signing key as the installed app. Separate GitHub Actions runners may sign with different debug keys. If Android reports a signing mismatch, export a full backup before uninstalling the previous build and restore it from the new installation. Google Play publication is unnecessary.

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

## Appearance

Choose **Light**, **Dark**, or **System default** in **Settings → Appearance**. Changes apply immediately and persist on the device. System default follows Android’s theme. Android’s picker and share sheet are system screens and follow Android’s settings.

## Dictionary and saving

Search in English or Russian on the opening screen. Russian inflected forms such as **книгами** and **работаю** lead to their dictionary entries. Toggle the Cyrillic keyboard when needed. Tap the bookmark to save directly to Box 1, or open a result for meanings, examples, grammar and word forms. Unbookmarking keeps the study record available if you save the entry again.

## Example sentences

Tap a word in **Dictionary** or **Saved** to see its meaning, pronunciation, and example. Practice also shows an available example after you answer. For many Russian spellings, LexiBox supplies a short bilingual example without a connection. Add a personal example through **Edit word → Examples and context practice**. Personal and imported examples take priority and remain in backups. Community examples are bundled, attributed, and ranked against your saved vocabulary and review history. Tap a Russian word in a sentence to look it up and save it without leaving the review.

## Practice and pronunciation

- The six modes each maintain their own schedule. Due independent recall with Good or Easy moves up one box. Hard shortens a due review’s interval while retaining its box. Again and misses reset to Box 1. Early correct practice, retries, reveals and slow listening prompts don’t advance a box.
- New entries remain unassessed until reviewed. A miss can be retried after intervening questions. A one-entry session needs a later session to supply an independent retry.
- Activity records actual foreground use by section. Dictionary reading can continue for five minutes without input and other sections for two minutes. There is no daily study goal or time limit. Open **Activity** for date filters, time charts and review statistics.
- In **Settings → Pronunciation**, check the selected language’s voice. In Android **Text-to-speech output**, choose an engine and download that language’s offline voice data. Voice installation is managed by Android. LexiBox uses synthetic speech and prefers installed offline voices for the selected language.
- Russian entries show an offline Latin-letter pronunciation guide in the library and after answering. Capitals mark known stress, and the guide leaves unknown stress unmarked. You can enter your own phonetics or IPA in the editor or import them with your vocabulary. Your supplied transcription is used when available.
- Android asks for notification permission only when enabling reminders. Reminders use inexact local-time alarms and may be delayed by battery management.

## Import, export and backups

In **Vocabulary**, use **Import Words** to choose a UTF-8 CSV or JSON file, or paste CSV, JSON, or lines of words and meanings separated by a tab or pipe. The preview marks invalid rows and duplicates before any write. Choose to skip duplicates, update existing entries, or add separate entries. Updates keep existing review history and schedules. Entries without an authored context get an example-based cloze when possible or a cue based on the imported meaning.

Use the vocabulary filters and select words to export a subset, or choose **Export** and pick a category, tag, or Leitner box. Boxes belong to individual training modes. **Any mode** includes entries in the selected box in at least one mode. Choose CSV for spreadsheet editing or JSON for vocabulary and review history. Android can save to a location you select or open its share sheet.

Use **Settings → Data and backups → Restore backup** to pick a validated JSON backup. Merge keeps local settings and the saved session, deduplicates matching history, and uses the latest matching review. For overlapping per-language study times it uses the longer recorded time for the day. Replace restores the whole validated snapshot in one transaction after confirmation. A scoped JSON export contains the filtered entries and their learning history. Use the all-word JSON backup to capture the saved session and daily study time.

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

A minimal CSV uses `language,spelling,meanings`. Separate multiple meanings with `|`. LexiBox CSV exports include every field, including category, tags and notes. The first example and its translation have their own columns. Additional examples, prompts, and sources use JSON within their CSV cells. Use vocabulary JSON for complete transfer between apps whenever possible.

## Release signing

Generate a dedicated release keystore with `keytool` or Android Studio. Keep the file and credentials in encrypted storage with a recoverable backup. Sign versioned builds using that same key and increment `versionCode` for future upgrades. Android Studio’s **Generate Signed Bundle / APK** or the SDK’s `zipalign` and `apksigner` tools can sign release builds locally. Use protected CI secrets and ephemeral files if automating release signing. Keep all keystores, passwords, and credentials out of Git.

## Project notes

- [Dictionary sources and licensing](docs/DICTIONARY.md)
- [Data model, migrations, and implementation report](docs/IMPLEMENTATION.md)
- [Android device acceptance checklist](docs/DEVICE-ACCEPTANCE.md)
