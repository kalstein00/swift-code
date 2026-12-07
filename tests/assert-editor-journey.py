"""Check preview replacement and pending text in native Herdr frame captures."""

import argparse
import csv
import io
from pathlib import Path
import subprocess
import sys


def recognize(frame, tesseract):
    result = subprocess.run(
        [tesseract, str(frame), "stdout", "--psm", "11", "tsv"],
        check=True,
        capture_output=True,
        encoding="utf-8",
    )
    page, *rows = csv.DictReader(io.StringIO(result.stdout), delimiter="\t")
    width = int(page["width"])
    height = int(page["height"])
    return " ".join(
        row["text"].upper()
        for row in rows
        if row["text"]
        and .49 * width <= int(row["left"]) < .823 * width
        and .095 * height <= int(row["top"]) < .28 * height
    )


def verify(captures, client, target, tesseract):
    source = "REMOTE" if target == "ssh" else client.upper()
    marker = "SSH" if target == "ssh" else "LOCAL"
    prefix = captures / f"editor3-{client}-{target}"
    expected_frames = {
        "preview-a": ("ALPHA.TXT", "PREVIEW", f"{source} ALPHA ORIGINAL"),
        "preview-b": ("BETA.TXT", "PREVIEW", f"{source} BETA ORIGINAL"),
        "strip": ("ALPHA.TXT", "BETA.TXT", "GAMMA.TXT", "PREVIEW", f"{source} GAMMA ORIGINAL"),
        "alpha-pending": ("ALPHA.TXT", f"{marker} ALPHA PENDING", f"{source} ALPHA ORIGINAL"),
        "beta-pending": ("BETA.TXT", f"{marker} BETA PENDING", f"{source} BETA ORIGINAL"),
    }
    for step, expected in expected_frames.items():
        text = recognize(Path(f"{prefix}-{step}.png"), tesseract)
        print(f"{client}/{target} {step} — {text}")
        for phrase in expected:
            assert phrase.replace(".", "") in text.replace(".", ""), f"{step}: missing {phrase!r}"
        if step == "preview-b":
            assert "ALPHATXT" not in text.replace(".", ""), "Beta did not replace the Alpha preview"
        if step == "strip":
            assert text.count("PREVIEW") == 1, "Only Gamma should be a preview"
        if step.endswith("-pending"):
            other = "BETA PENDING" if step.startswith("alpha") else "ALPHA PENDING"
            assert other not in text, "The two tabs share the same pending text"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("captures", type=Path)
    parser.add_argument("client", choices=["windows", "linux"])
    parser.add_argument("target", choices=["local", "ssh"])
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.captures, args.client, args.target, args.tesseract)
