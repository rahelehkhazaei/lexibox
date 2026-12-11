# Implementation report

LexiBox uses Capacitor 7.6.11, React, TypeScript, Vite 7 and native Android APIs. The dependency lockfile captures the npm dependency graph. Android uses compile and target SDK 35, min SDK 23, AGP 8.7.2, Gradle 8.11.1 and JDK 21. The Android build uses `com.lexibox.app`.

## Storage and migrations

The app creates a private SQLite database in WAL mode. Each record stores the TypeScript domain payload as JSON in a keyed SQLite row. Native writes update the changed records, settings and session in one transaction. A revision check rejects stale writes. The frontend serializes commands and only displays committed state. A submitted answer and a subsequent rating occupy separate auditable events, so the app can restore feedback awaiting a rating after an interruption.

| Schema | Tables and keys |
|---|---|
| 1 | `entries`, `collections`, `reviews`, `history`; each has a unique ID, payload and insertion sequence. Review keys are the entry ID and mode. The `meta` table stores settings and a revision counter. |
| 2 | Adds `study`, keyed by local date and language, and a singleton `session` table. Migration copies any saved v1 session from `meta` and removes the old session key. |

The JSON interchange version is independent of the database schema version. LexiBox exports backup schema 2 with derived learning statistics and restores schemas 1 and 2. Schema 1 entries receive blank notes when absent. Full replacement clears and rewrites record tables in one transaction after validation and confirmation. Merge keeps local preferences and the saved session, matches categories by language and name, matches vocabulary by identity or spelling, and deduplicates imported attempt IDs. If both snapshots cover the same study day and language, merge keeps the larger study duration.

A one-time library migration removes fingerprint-matched, untouched starter entries with no attempt, review or active draft. Edited and studied starters and all user-created entries stay in the database with their learning history. Clean installs require no migration. Vocabulary deletion preserves recorded attempts and removes associated future reviews. Manual false-rejection corrections append events and can teach the evaluator an alternate answer.

CSV and JSON imports validate individual records, preview duplicates, and write the resulting rows atomically. Duplicate updates preserve entry identifiers and learning history. The context mode uses supplied prompts first, then a bilingual cloze when an example contains the spelling, or a cue based on the imported meaning. New contexts add no unverified example sentences. A scoped JSON backup contains data associated with its entries. Daily study time is recorded by language and date and remains in all-word backups.

## Learning rules

The five Leitner intervals are 1, 2, 4, 7 and 14 calendar days. Due dates are date-only; attempt and promotion records carry both the instant and IANA timezone. Promotion checks require the local day to have advanced in both the previous promotion’s timezone and the current timezone. This prevents a timezone hop or clock rewind from creating a second promotion. Each training mode owns independent evidence, including listening comprehension and listening spelling. Reinsertions are prompted after one or two intervening questions and don’t earn promotion.

The evaluator accepts normalized exact matches, configured synonyms and alternate wording. Russian endings and typo detection are deterministic heuristics. Near matches receive feedback and require explicit acceptance to become eligible in a future independent review.

## Native integration and limits

- Android TextToSpeech is initialized lazily and reports unavailable, network, or offline voices. It rejects mismatched languages and handles utterance completion, cancellation and errors. The availability and quality of offline voices depend on the Android engine installed on the device.
- Android manages shared file selection and local alarms. The app uses user-selected export locations, and the user controls reminder permission.
- The bundled Russian extract is finite and archived. Other languages use user data. The app includes no remote enrichment or AI API calls.
- The browser is a frontend preview. Native audio, reminder scheduling, Android file export, and SQLite are Android capabilities. Physical-device checks are listed separately in [Device acceptance](DEVICE-ACCEPTANCE.md).

## Verification

Automated tests cover all six practice modes, theme persistence and system changes, empty initialization, upgrade preservation, Cyrillic and UTF-8 handling, a 5,000-row import, duplicate policies, cancellation, CSV round trips, backup schema compatibility, learning history merges, and SQLite replacement rollback. Physical-device checks remain in [Device acceptance](DEVICE-ACCEPTANCE.md).
