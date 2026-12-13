#!/usr/bin/env python3
"""Build a compact, separately licensed OpenRussian lookup dataset."""
import csv
import json
import re
import sys
from pathlib import Path

source = Path(sys.argv[1])
output = Path("public/dictionary/openrussian.json")
groups = {"nouns": ("noun", 5500), "verbs": ("verb", 3100), "adjectives": ("adjective", 2850), "others": ("", 1600)}
fields = {
    "sg_nom": "Nominative singular", "sg_gen": "Genitive singular", "sg_dat": "Dative singular",
    "sg_acc": "Accusative singular", "sg_inst": "Instrumental singular", "sg_prep": "Prepositional singular",
    "pl_nom": "Nominative plural", "pl_gen": "Genitive plural", "pl_dat": "Dative plural",
    "pl_acc": "Accusative plural", "pl_inst": "Instrumental plural", "pl_prep": "Prepositional plural",
    "presfut_sg1": "Nonpast 1st person singular", "presfut_sg2": "Nonpast 2nd person singular",
    "presfut_sg3": "Nonpast 3rd person singular", "presfut_pl1": "Nonpast 1st person plural",
    "presfut_pl2": "Nonpast 2nd person plural", "presfut_pl3": "Nonpast 3rd person plural",
    "imperative_sg": "Imperative singular", "imperative_pl": "Imperative plural",
    "past_m": "Past masculine", "past_f": "Past feminine", "past_n": "Past neuter", "past_pl": "Past plural",
    "comparative": "Comparative", "superlative": "Superlative", "short_m": "Short masculine",
    "short_f": "Short feminine", "short_n": "Short neuter", "short_pl": "Short plural",
}
for code, gender in (("m", "Masculine"), ("f", "Feminine"), ("n", "Neuter"), ("pl", "Plural")):
    for case, label in (("nom", "nominative"), ("gen", "genitive"), ("dat", "dative"),
                        ("acc", "accusative"), ("inst", "instrumental"), ("prep", "prepositional")):
        fields[f"decl_{code}_{case}"] = f"{gender} {label}"


def stress(text):
    return re.sub(r"([аеёиоуыэюяАЕЁИОУЫЭЮЯ])'", lambda mark: mark[1] + "\u0301", text.strip())


result = []
for table, (part, limit) in groups.items():
    count = 0
    with (source / f"{table}.csv").open(encoding="utf-8-sig", newline="") as file:
        for row in csv.DictReader(file, delimiter="\t"):
            word = (row.get("bare") or "").strip()
            translations = (row.get("translations_en") or "").strip()
            if not re.fullmatch(r"[а-яёА-ЯЁ][а-яёА-ЯЁ –-]*", word) or not translations:
                continue
            meanings = list(dict.fromkeys(item.strip() for item in re.split(r";|,(?![^()]*\))", translations) if item.strip()))
            # Preserve explanatory commas inside parentheses.
            senses = [
                [piece.strip() for piece in re.split(r",(?=[^()]*(?:\(|$))", group) if piece.strip()]
                for group in translations.split(";") if group.strip()
            ]
            item = {"spelling": word, "meanings": meanings}
            if len(senses) > 1:
                item["senses"] = senses
            for field, value in {
                "stressed": stress(row.get("accented") or ""),
                "partOfSpeech": part,
                "gender": {"m": "masculine", "f": "feminine", "n": "neuter"}.get(row.get("gender"), ""),
                "grammar": ", ".join(label for key, label in {
                    "animate": "Animate", "indeclinable": "Indeclinable",
                    "sg_only": "Singular only", "pl_only": "Plural only",
                }.items() if row.get(key) == "1"),
                "aspect": (row.get("aspect") or "").strip(),
                "partner": (row.get("partner") or "").strip() if table == "verbs" else "",
                "inflections": "\n".join(f"{label}: {stress(row[key])}" for key, label in fields.items() if row.get(key)),
            }.items():
                if value:
                    item[field] = value
            result.append(item)
            count += 1
            if count == limit:
                break

output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{len(result)} entries written to {output}")
