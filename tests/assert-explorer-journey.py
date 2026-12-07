"""Check native File Explorer captures before and after an external rename."""

import argparse
import csv
import io
from pathlib import Path
import subprocess


def read_frame(frame, tesseract):
    result = subprocess.run(
        [tesseract, str(frame), "stdout", "--psm", "11", "tsv"],
        check=True, capture_output=True, encoding="utf-8",
    )
    page, *rows = csv.DictReader(io.StringIO(result.stdout), delimiter="\t")
    width = int(page["width"])
    tree = []
    editor = []
    for row in rows:
        word = row["text"].lower()
        if not word:
            continue
        x = int(row["left"]) / width
        if .329 <= x < .49:
            tree.append((int(row["top"]), word))
        elif .49 <= x < .823:
            editor.append(word)
    return " ".join(word for _, word in sorted(tree)), " ".join(editor)


def verify(created, opened, marker, tesseract):
    tree, _ = read_frame(created, tesseract)
    assert "created.txt" in tree, f"New file missing: {tree}"
    tree, editor = read_frame(opened, tesseract)
    tree = tree.replace("folder1o", "folder10").replace("folderio", "folder10")
    position = 0
    for item in ["folder2", "nested", "renamed.txt", "folder10", "root.txt"]:
        found = tree.find(item, position)
        assert found >= 0, f"Missing or out-of-order {item}: {tree}"
        position = found + len(item)
    assert "created.txt" not in tree, f"Old name remains after rename: {tree}"
    assert "renamed.txt" in editor and "preview" in editor and marker.lower() in editor, editor
    print(f"External rename and preview passed: {opened}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("created", type=Path)
    parser.add_argument("opened", type=Path)
    parser.add_argument("marker")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.created, args.opened, args.marker, args.tesseract)
