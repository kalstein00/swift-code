"""Check native Perforce changelist, diff, and submission captures."""

import argparse
import csv
import io
import re
import subprocess


def verify(prefix, tesseract):
    def read(step):
        result = subprocess.run(
            [tesseract, f"{prefix}-{step}.png", "stdout", "--psm", "11"],
            check=True, capture_output=True, encoding="utf-8",
        )
        return " ".join(result.stdout.lower().split())

    opened = read("opened")
    assert "opened in" in opened, opened
    tsv = subprocess.run(
        [tesseract, f"{prefix}-opened.png", "stdout", "--psm", "11", "tsv"],
        check=True, capture_output=True, encoding="utf-8",
    ).stdout
    words = [(row["text"].lower(), int(row["top"]) + int(row["height"]) // 2)
             for row in csv.DictReader(io.StringIO(tsv), delimiter="\t") if row["text"]]
    for path, action in (("add", "add"), ("delete", "delete"), ("edit", "edit")):
        assert any(abs(a - b) < 12 for word, a in words if word == f"{path}.txt"
                   for verb, b in words if verb == action), opened
    for step, phrase in (("edit-diff", "p4 edit content"), ("add-diff", "p4 add content"),
                         ("delete-diff", "p4 delete baseline")):
        text = read(step)
        assert phrase in text, (step, text)
    submitted = read("submitted")
    assert re.search(r"\bsubmitted\s+#\d+", submitted), submitted
    assert "separate pending" in submitted, submitted
    print(f"Perforce journey passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.tesseract)
