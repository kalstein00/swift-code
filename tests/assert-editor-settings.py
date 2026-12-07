"""Check native editor settings captures and the whitespace saved by the editor."""

import argparse
from pathlib import Path
import subprocess


def verify(prefix, sample, second, tesseract):
    def read(step):
        result = subprocess.run(
            [tesseract, f"{prefix}-{step}.png", "stdout", "--psm", "11"],
            check=True, capture_output=True, encoding="utf-8",
        )
        return " ".join(result.stdout.lower().split())

    before = read("before")
    assert "font size 14" in before and "word wrap off" in before, before
    wrapped = read("wrap")
    assert "font size 18" in wrapped and "word wrap on" in wrapped, wrapped
    assert "editor window" in wrapped, wrapped
    themed = read("theme")
    assert "comment sample" in themed and "string sample" in themed, themed
    other = read("second")
    assert "second sample" in other and "tabs10" in other, other
    assert sample.read_bytes().splitlines()[-1] == b"    SPACES10"
    assert second.read_bytes().splitlines()[-1] == b"\tTABS10"
    print(f"Editor settings passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("sample", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.sample, args.second, args.tesseract)
