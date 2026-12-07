"""Verify the later workspace match and the zero-result state in native frames."""

import argparse
import csv
import io
import re
import subprocess


def read_frame(path, tesseract):
    result = subprocess.run(
        [tesseract, path, "stdout", "--psm", "11", "tsv"],
        check=True, capture_output=True, encoding="utf-8",
    )
    page, *rows = csv.DictReader(io.StringIO(result.stdout), delimiter="\t")
    width = int(page["width"])
    groups = ([], [])
    for row in rows:
        x = int(row["left"]) / width
        if .329 <= x < .823 and row["text"]:
            groups[int(x >= .49)].append(row["text"].lower())
    return tuple(" ".join(group) for group in groups)


def verify(prefix, tesseract):
    sidebar, _ = read_frame(f"{prefix}-results.png", tesseract)
    for name in ("aa", "bb"):
        for line in (4, 95):
            assert re.search(rf"{name}\s*[/\\]\s*content\.txt\s*:\s*{line}\b", sidebar), sidebar
    _, editor = read_frame(f"{prefix}-opened.png", tesseract)
    assert "content.txt" in editor, editor
    assert re.search(r"crossneedle\s+bb\s+row\s+95\b", editor), editor
    sidebar, _ = read_frame(f"{prefix}-zero.png", tesseract)
    assert "no matches" in sidebar and "content.txt:" not in sidebar, sidebar
    print(f"Content search passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix", help="Shared path prefix of the results, opened and zero frames")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.tesseract)
