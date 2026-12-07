"""Verify split-editor transitions, live text, and the reference viewport."""

import argparse
import csv
import io
import subprocess


def read_capture(path, tesseract):
    output = subprocess.run(
        [tesseract, path, "stdout", "--psm", "11", "tsv"],
        check=True, capture_output=True, encoding="utf-8",
    ).stdout
    rows = list(csv.DictReader(io.StringIO(output), delimiter="\t"))
    width = int(rows[0]["width"])
    return width, [(int(row["left"]), int(row["top"]), row["text"].upper())
                   for row in rows if row["text"]]


def region(capture, left, right):
    width, words = capture
    return " ".join(word for x, _, word in words if width * left <= x < width * right)


def first_marker(capture):
    width, words = capture
    numbers = [(y, int(word)) for x, y, word in words
               if width * .49 <= x < width * .525 and y > width * .115 and word.isdecimal()]
    assert numbers, "The reference pane has no visible line marker"
    return min(numbers)[1]


def verify(prefix, tesseract, check):
    def frame(step):
        return read_capture(f"{prefix}-{step}.png", tesseract)

    if check in ("all", "functional"):
        for step, marker in (("mirrored-right", "RIGHTSYNC"), ("mirrored-left", "LEFTSYNC")):
            capture = frame(step)
            assert marker in region(capture, .49, .656), step
            assert marker in region(capture, .656, .823), step
        assert "SECOND TAB" in region(frame("stacked"), .49, .823)
        stacked = region(frame("stacked-sync"), .49, .823)
        assert stacked.count("UPSYNC") == 2, stacked
        print(f"Split layout and bidirectional editing passed: {prefix}")
    if check in ("all", "viewport"):
        before = first_marker(frame("before"))
        after = first_marker(frame("after"))
        assert before == after, f"Reference viewport moved from line {before} to {after}"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("--tesseract", default="tesseract")
    parser.add_argument("--check", choices=["all", "functional", "viewport"], default="functional")
    args = parser.parse_args()
    verify(args.prefix, args.tesseract, args.check)
