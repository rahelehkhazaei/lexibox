# Dictionary sources and licensing

The bundled `public/dictionary/openrussian.json` adapts four archived tables from the [OpenRussian public dictionary data](https://github.com/Badestrand/russian-dictionary/tree/50e210c4803237779cb562bc1abcea529066031c), maintained by [OpenRussian and contributors](https://en.openrussian.org). The upstream repository licenses its data under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The adapted JSON is distributed under CC BY-SA 4.0. The distributed dictionary folder contains the full upstream license and an attribution notice. The adapter selects and filters 3,900 rows, converts stress notation and grammatical labels, splits English glosses and serializes the result to JSON. Regenerate it with `python3 scripts/build_dictionary.py /path/to/archived-openrussian-checkout` from the repository root.

The archived tables supply translations, stress, some parts of speech and grammar, paradigms, and some aspectual partners. IPA, beginner phonetics, and parallel examples are absent from this extract. The separate LexiBox starter provider supplies original short examples, contextual prompts and available phonetics or IPA for its own entries. The upstream project cites Tatoeba for its sentence collection. No Tatoeba data was copied into the bundled extract.

Archived glosses may be ambiguous. Review them before saving. One spelling per language is supported, so add meanings to the existing entry for homographs. Leave unavailable fields blank, complete them manually, or import enriched entries with their source.
