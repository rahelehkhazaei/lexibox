#!/usr/bin/env python3
"""Build a short, attributed bilingual example index from Tatoeba exports."""
import argparse
import bz2
from collections import defaultdict
import hashlib
import heapq
import json
from pathlib import Path
import re
import tarfile
import unicodedata

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("exports", type=Path, help="directory with the detailed sentence exports and links.tar.bz2")
parser.add_argument("--language", choices=["ru", "de"], default="ru")
args = parser.parse_args()
directory = args.exports
german = args.language == "de"
target_file = "deu.tsv.bz2" if german else "rus.tsv.bz2"
path = Path("public/dictionary")
dictionary = json.loads((path / ("german.json" if german else "openrussian.json")).read_text(encoding="utf-8"))
token = re.compile(r"[a-zäöüß]+(?:[-‐‑][a-zäöüß]+)*" if german else r"[а-яё]+(?:[-‐‑][а-яё]+)*")
english_token = re.compile(r"[a-z]+")
omit = set("a an and as at be by for from in it of on or that the this to with you your".split())
sensitive = re.compile(r"\b(?:fuck\w*|shit\w*|bitch\w*|porn\w*|rape\w*|suicid\w*|murder\w*|kill\w*|dead|corpse|sex|nazi\w*)\b", re.I)


def spelling_key(text):
    return " ".join(token.findall(unicodedata.normalize("NFC", text.lower()).replace("\u0301", "").replace("\u0300", "").replace("‐", "-").replace("‑", "-")))


def glosses(text):
    return set(english_token.findall(text.lower())) - omit


def sentences(file):
    with bz2.open(directory / file, "rt", encoding="utf-8") as lines:
        for line in lines:
            fields = line.rstrip("\n").split("\t")
            if len(fields) >= 6 and fields[3] and fields[3] != "\\N":
                yield int(fields[0]), fields[2], fields[3]


terms = defaultdict(set)
for item in dictionary:
    key = spelling_key(item["spelling"])
    if key:
        terms[key].update(glosses(" ".join(item["meanings"])))
lengths = {len(key.split()) for key in terms}
candidates = defaultdict(list)

for sentence_id, text, author in sentences(target_file):
    if not 10 <= len(text) <= 100 or text[-1] not in ".?!" or any(c in text for c in "[]{}<>\t"):
        continue
    words = spelling_key(text).split()
    if not 3 <= len(words) <= 14:
        continue
    score = 32 - abs(len(words) - 6) * 2 - len(text) / 15
    keys = {key for length in lengths for index in range(len(words) - length + 1)
            if (key := " ".join(words[index:index + length])) in terms}
    for key in keys:
        choices = candidates[key]
        item = (score, -sentence_id, text, author)
        if len(choices) < 22:
            heapq.heappush(choices, item)
        elif item > choices[0]:
            heapq.heapreplace(choices, item)

wanted = {-item[1] for items in candidates.values() for item in items}
links = defaultdict(set)
with tarfile.open(directory / "links.tar.bz2", "r|bz2") as archive:
    member = next(item for item in archive if item.isfile())
    with archive.extractfile(member) as rows:
        for line in rows:
            left, right = map(int, line.split())
            if left in wanted:
                links[left].add(right)
            if right in wanted:
                links[right].add(left)
english_ids = set().union(*links.values())
english = {
    sentence_id: (text, author, glosses(text))
    for sentence_id, text, author in sentences("eng.tsv.bz2")
    if sentence_id in english_ids and 8 <= len(text) <= 120 and not sensitive.search(text)
    and text[-1] in ".?!" and not any(c in text for c in "[]{}<>\t")
}

result = {}
for key, choices in candidates.items():
    pairs = []
    for score, neg_id, text, author in choices:
        target_id = -neg_id
        for english_id in links[target_id]:
            if english_id not in english:
                continue
            translation, translator, tokens = english[english_id]
            match = len(terms[key] & tokens)
            pairs.append((score + min(match, 2) * 12 - abs(len(text) - len(translation)) / 20,
                          target_id, text, author, english_id, translation, translator))
    if pairs:
        seen = set()
        result[key] = []
        for _, ru_id, text, author, en_id, translation, translator in sorted(pairs, reverse=True):
            if ru_id in seen:
                continue
            seen.add(ru_id)
            result[key].append([text, translation, ru_id, author, en_id, translator])
            if len(result[key]) == 5:
                break

output = path / ("tatoeba-examples-de.json" if german else "tatoeba-examples.json")
output.write_text("{\n" + ",\n".join(f"{json.dumps(key, ensure_ascii=False)}:{json.dumps(pairs, ensure_ascii=False)}" for key, pairs in sorted(result.items())) + "\n}\n", encoding="utf-8")
print(f"{len(result)} example keys out of {len(terms)} dictionary keys")
for name in (target_file, "eng.tsv.bz2", "links.tar.bz2"):
    with (directory / name).open("rb") as source:
        print(f"{hashlib.file_digest(source, 'sha256').hexdigest()}  {name}")
