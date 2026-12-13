#!/usr/bin/env python3
"""Build a mobile-friendly subset of FreeDict Ding and separate German form and IPA indexes."""
import argparse
import bz2
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("sources", type=Path, help="directory with the FreeDict TEI, Tatoeba export, UniMorph TSV and both German IPA Dict CSVs")
sources = parser.parse_args().sources
destination = Path("public/dictionary")
namespace = {"t": "http://www.tei-c.org/ns/1.0"}
tag = "{http://www.tei-c.org/ns/1.0}"
word = re.compile(r"[A-Za-zÄÖÜẞäöüß]+(?:-[A-Za-zÄÖÜẞäöüß]+)*")
valid_spelling = re.compile(rf"{word.pattern}(?: {word.pattern}){{0,2}}")
parts = {"n": "noun", "v": "verb", "adj": "adjective", "adv": "adverb", "pron": "pronoun",
         "prep": "preposition", "conj": "conjunction", "art": "article", "interj": "interjection"}
genders = {"masc": "masculine", "fem": "feminine", "neut": "neuter"}
preferred = {"Haus": ("house", "home"), "Straße": ("street", "road"), "gehen": ("go", "walk"),
             "lesen": ("read",), "sein": ("be",), "schön": ("beautiful", "nice"), "Bank": ("bank", "bench")}

frequency = Counter()
with bz2.open(sources / "deu.tsv.bz2", "rt", encoding="utf-8") as lines:
    for line in lines:
        fields = line.rstrip("\n").split("\t")
        if len(fields) < 3 or len(fields[2]) > 200:
            continue
        tokens = word.findall(fields[2].lower())
        frequency.update(tokens)
        frequency.update(f"{a} {b}" for a, b in zip(tokens, tokens[1:]))
        frequency.update(f"{a} {b} {c}" for a, b, c in zip(tokens, tokens[1:], tokens[2:]))

def clean(node):
    return " ".join("".join(node.itertext()).split()) if node is not None else ""

def value(node, name):
    return clean(node.find(name, namespace))

candidates = {}
with (sources / "deu-eng/deu-eng.tei").open("rb") as source:
    tree = ET.iterparse(source, events=("start", "end"))
    for event, node in tree:
        if event != "end" or node.tag != tag + "entry":
            continue
        spelling = value(node, "t:form/t:orth")
        score = frequency[spelling.lower()]
        if not score or len(spelling) > 48 or not valid_spelling.fullmatch(spelling):
            node.clear()
            continue
        pos = parts.get(value(node, "t:gramGrp/t:pos"), "")
        gender = genders.get(value(node, "t:gramGrp/t:gen"), "")
        senses = []
        for sense in node.findall("t:sense", namespace):
            glosses = list(dict.fromkeys(clean(quote) for quote in sense.findall("t:cit[@type='trans']/t:quote", namespace)))
            glosses = [meaning for meaning in glosses if 0 < len(meaning) <= 100 and not meaning.startswith("see ")]
            if glosses:
                senses.append(glosses[:8])
        node.clear()
        if not senses:
            continue
        key = (spelling, pos)
        row = candidates.setdefault(key, {"spelling": spelling, "senses": [], **({"partOfSpeech": pos} if pos else {})})
        if gender and gender not in row.get("gender", "").split(" / "):
            row["gender"] = " / ".join(filter(None, (row.get("gender"), gender)))
        for sense in senses:
            known = {meaning.lower() for group in row["senses"] for meaning in group}
            unique = [meaning for meaning in sense if meaning.lower() not in known]
            if unique and len(row["senses"]) < 9:
                row["senses"].append(unique)

def priority(row):
    head = row["spelling"]
    return (-frequency[head.lower()], head, not row.get("partOfSpeech"))

ranked = sorted(candidates.values(), key=priority)
rows = [row for row in ranked if " " not in row["spelling"]][:18_000]
rows += [row for row in ranked if " " in row["spelling"] and frequency[row["spelling"].lower()] >= 5][:800]
rows.sort(key=priority)
for row in rows:
    gloss_order = preferred.get(row["spelling"], ())
    row["senses"].sort(key=lambda sense: next((index for index, gloss in enumerate(gloss_order) if gloss in sense), len(gloss_order)))
    row["meanings"] = [gloss for sense in row["senses"] for gloss in sense]

def write(file, value):
    (destination / file).write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

write("german.json", rows)
lexemes = {(row["spelling"], row.get("partOfSpeech", "")) for row in rows}
headwords = {spelling for spelling, _ in lexemes}
forms = defaultdict(lambda: defaultdict(set))
form_pos = {"V": "verb", "V.PTCP": "verb", "N": "noun", "ADJ": "adjective"}
cases = {"NOM": "Nominative", "ACC": "Accusative", "DAT": "Dative", "GEN": "Genitive"}

with (sources / "unimorph-deu.tsv").open(encoding="utf-8") as lines:
    for line in lines:
        fields = line.strip().split("\t")
        if len(fields) != 3:
            continue
        lemma, form, features = fields
        kind, *features = features.split(";")
        if (lemma, form_pos.get(kind)) not in lexemes or lemma == form or not word.fullmatch(form):
            continue
        if kind == "N":
            case = next((name for code, name in cases.items() if code in features), None)
            label = f"{case} {'plural' if 'PL' in features else 'singular'}" if case else "Inflected form"
        elif kind.startswith("V"):
            tense = "Present" if "PRS" in features else "Past" if "PST" in features else "Perfect" if "PRF" in features else ""
            person = next((value for value in ("1", "2", "3") if value in features), "")
            suffix = f" · {person}{ {'1': 'st', '2': 'nd', '3': 'rd'}[person]} person {'plural' if 'PL' in features else 'singular'}" if person else ""
            if kind == "V.PTCP":
                label = f"{tense} participle".strip().capitalize()
            elif "IMP" in features:
                label = f"Imperative{' plural' if 'PL' in features else ''}"
            else:
                mood = " subjunctive" if "SBJV" in features else ""
                label = f"{tense or 'Verb form'}{mood}{suffix}"
        elif "CMPR" in features:
            label = "Comparative"
        elif "SPRL" in features:
            label = "Superlative"
        else:
            label = "Adjective inflection"
        forms[(lemma, form_pos[kind])][label].add(form)

serial = [[lemma, pos, "\n".join(f"{label}: {', '.join(sorted(values))}" for label, values in sorted(groups.items()))]
          for (lemma, pos), groups in sorted(forms.items())]
write("german-forms.json", serial)

ipa = {}
for file in ("de_dewikt.csv", "de_enwikt.csv"):
    with (sources / file).open(encoding="utf-8") as source:
        for spelling, pronunciation, *_ in csv.reader(source):
            if spelling in headwords and pronunciation and spelling not in ipa:
                ipa[spelling] = pronunciation
write("german-ipa.json", ipa)
print(f"{len(rows)} German entries, {len(forms)} paradigms, {len(ipa)} IPA entries")
