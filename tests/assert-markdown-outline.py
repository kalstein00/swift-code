"""Verify active Markdown Outline text and the caret after an unsaved move."""

import argparse
import csv
import io
import re
import subprocess


def verify(prefix, client, tesseract):
    outline_left = {"windows": 1317, "linux": 1053}[client]
    editor_left = {"windows": 784, "linux": 627}[client]

    def read(step, left, right):
        result = subprocess.run(
            [tesseract, f"{prefix}-{step}.png", "stdout", "--psm", "11", "tsv"],
            check=True, capture_output=True, encoding="utf-8",
        )
        rows = csv.DictReader(io.StringIO(result.stdout), delimiter="\t")
        return " ".join(row["text"].lower() for row in rows
                        if row["text"] and left <= int(row["left"]) < right)

    def outline(step):
        return read(step, outline_left, 2000)

    birch = outline("birch")
    assert "birchroot" in birch and "birchleaf" in birch and "ashroot" not in birch, birch
    ash = outline("ash")
    assert "ashroot" in ash and "ashleaf" in ash and "fencedfake" not in ash, ash
    moved = outline("moved")
    assert "ashmoved" in moved and "ashleaf" not in moved, moved
    caret = read("cursor", editor_left, outline_left)
    assert re.search(r"\bz\S{0,3}\s+ashmoved\b", caret), caret
    plain = outline("plain")
    assert "no outline entries" in plain and "ashmoved" not in plain, plain
    print(f"Markdown outline passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("client", choices=["windows", "linux"])
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.client, args.tesseract)
