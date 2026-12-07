"""Verify the source Outline and typed caret markers in native editor captures."""

import argparse
import csv
import io
import re
import subprocess


def verify(prefix, client, tesseract):
    editor_left, split = {"windows": (784, 1317), "linux": (627, 1053)}[client]

    def read(step, left, right):
        output = subprocess.run(
            [tesseract, f"{prefix}-{step}.png", "stdout", "--psm", "11", "tsv"],
            check=True, capture_output=True, encoding="utf-8",
        ).stdout
        words = csv.DictReader(io.StringIO(output), delimiter="\t")
        return " ".join(row["text"].lower() for row in words
                        if row["text"] and left <= int(row["left"]) < right)

    for step, label, caret in (
        ("c", "c_proto", r"int\s+z\W*[ckt]_proto"),
        ("cpp-alpha", "demo::alpha::shared", r"int\s+z\W*shared\s*\(int"),
        ("cpp-beta", "demo::beta::shared", r"int\s+z\W*shared\s*\(double"),
        ("py", "py_source", r"z[\w|]{2,5}\s+py_source"),
        ("js", "jssource", r"z[|lI\W]*function\s+jssource"),
        ("js-moved", "jsmoved", r"z[|lI\W]*function\s+jsmoved"),
    ):
        outline = read(step, split, 2000)
        assert label in outline.replace(" ", "").replace("issource", "jssource").replace("ismoved", "jsmoved"), (step, outline)
        editor = read(f"{step}-proof", editor_left, split)
        assert re.search(caret, editor), (step, editor)
    print(f"Source outline passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("client", choices=["windows", "linux"])
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.client, args.tesseract)
