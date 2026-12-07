"""Check duplicate filename selection, recents, and Escape focus in native frames."""

import argparse
import csv
import io
import re
import subprocess


def recognize(path, tesseract, picker=False):
    result = subprocess.run(
        [tesseract, path, "stdout", "--psm", "11", *(["tsv"] if picker else [])],
        check=True, capture_output=True, encoding="utf-8",
    )
    content = result.stdout
    if picker:
        page, *rows = csv.DictReader(io.StringIO(content), delimiter="\t")
        width, height = int(page["width"]), int(page["height"])
        content = " ".join(
            row["text"] for row in rows
            if .227 <= int(row["left"]) / width < .35 and .12 <= int(row["top"]) / height < .37
        )
    return re.sub(r"\.\s+txt\b", ".txt", " ".join(content.lower().split()))


def verify(prefix, tesseract):
    results = recognize(f"{prefix}-results.png", tesseract, picker=True)
    assert "search filenames" in results, results
    assert re.search(r"match\.txt\s+aa\s+match\.txt\s+bb", results), results
    opened = recognize(f"{prefix}-opened.png", tesseract)
    # The native caret can overlap the first glyph in an unfrozen preview.
    assert re.search(r"\b[sb]?econ[do] match\b", opened) and "first match" not in opened, opened
    recent = recognize(f"{prefix}-recent.png", tesseract, picker=True)
    assert "search filenames" in recent and re.search(r"match\.txt\s+bb", recent), recent
    cancelled = recognize(f"{prefix}-cancelled.png", tesseract)
    assert "search filenames" not in cancelled, cancelled
    assert "second match" in cancelled and "cancelled" in cancelled, cancelled
    print(f"Filename picker passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix", help="Shared path prefix of the four frames")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.tesseract)
