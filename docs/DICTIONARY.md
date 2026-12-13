# Dictionary sources and licensing

The bundled `public/dictionary/openrussian.json` adapts four archived tables from the [OpenRussian public dictionary data](https://github.com/Badestrand/russian-dictionary/tree/50e210c4803237779cb562bc1abcea529066031c), maintained by [OpenRussian and contributors](https://en.openrussian.org). The upstream repository licenses its data under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The adapted JSON is distributed under CC BY-SA 4.0. The distributed dictionary folder contains the full upstream license and an attribution notice. The adapter selects and filters 13,050 rows, converts stress notation and grammatical labels, splits English glosses and serializes the result to JSON. Regenerate it with `python3 scripts/build_dictionary.py /path/to/archived-openrussian-checkout` from the repository root.

The archived tables supply translations, stress, some parts of speech and grammar, paradigms, and some aspectual partners. IPA, beginner phonetics, and parallel examples are absent from this extract. Example sentences are distributed in a separate index.

Archived glosses may be ambiguous. Review them before saving. Entries sharing a spelling may have different senses. A community example illustrates an attested use of the spelling. Leave unavailable fields blank, complete them manually, or import enriched entries with their source.

## Offline examples

The separate `public/dictionary/tatoeba-examples.json` contains short Russian–English candidate pairs for 9,240 dictionary spellings adapted from the [Tatoeba downloads](https://tatoeba.org/en/downloads), used under [CC BY 2.0 France](https://creativecommons.org/licenses/by/2.0/fr/). Original texts, sentence IDs, and both contributors’ usernames are included. Each community example has a **Source and credits** disclosure with links to the original sentences.

LexiBox selects short, directly linked bilingual examples and indexes them by exact Russian spelling after removing stress marks. Up to five attributed pairs per spelling let the app select and rotate examples locally. The source machine-readable exports have these SHA-256 digests.

| Tatoeba export | SHA-256 |
| --- | --- |
| Russian detailed | `28daaf84492d66f46dff4745752b01bd9078e29b59243eebb6843cfa035b9066` |
| English detailed | `ee9eda9177f28eae95eaa3c4a88f4ac57db02095c9061374c89c23054bbcfcb6` |
| Links | `255e8287edfe15b2157588798bdbfaeae43e49dce9cca7c1db712acf49be0` |

Download the [Russian detailed sentences](https://downloads.tatoeba.org/exports/per_language/rus/rus_sentences_detailed.tsv.bz2), [English detailed sentences](https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences_detailed.tsv.bz2) and [links archive](https://downloads.tatoeba.org/exports/links.tar.bz2) as `rus.tsv.bz2`, `eng.tsv.bz2` and `links.tar.bz2`. Run `python3 scripts/build_examples.py /path/to/exports` from the repository root. Tatoeba refreshes its downloads.

LexiBox also includes original examples for a few beginner words and phrases. An example in the user’s entry takes precedence over these sources. The app displays any available fallback without changing the user’s word, examples, context prompts, or review history.

## Data choices

- **OpenRussian.** The CC BY-SA archived TSVs contain bilingual glosses and attested paradigms. LexiBox preserves grouped glosses where the archive marks them and indexes named forms for lookup. The archive lacks dependable sense identifiers, frequency ranks, CEFR labels, and IPA. Display fields are omitted when the source provides no value.
- **Tatoeba.** The CC BY 2.0 FR downloads provide Russian and directly linked English texts with contributors. LexiBox filters and ranks a compact offline subset. The archive has uneven coverage and sentence annotations. Gloss matching uses English cue words, and editorial examples use an explicitly assigned sense. Corpus matches can be imperfect.
- **Other linguistic sources.** OpenCorpora supplies monolingual morphology with its own licensing and integration costs. The archived OpenRussian paradigms cover the forms needed for the evaluated workflow, so there is no second morphology dependency. Frequency and proficiency labels remain unset for individual headwords. The user’s difficulty preference controls ranking, and a coarse estimate is based on learned vocabulary.
- **Pronunciation and generation.** The app uses the installed Android Russian TTS engine. No audio from the source corpora is redistributed. Remote generation and basic translation APIs are excluded from the offline workflow.
