"""Check native pending edits and the comparison after an SSH interruption."""

import argparse
import re
import subprocess


def verify(prefix, tesseract):
    def read(step):
        result = subprocess.run(
            [tesseract, f"{prefix}-{step}.png", "stdout", "--psm", "11"],
            check=True, capture_output=True, encoding="utf-8",
        )
        return " ".join(result.stdout.lower().split())

    offline = read("offline")
    assert re.search(r"pendingqu(?:ie|et|te)t\b", offline), offline
    reopened = read("reopened")
    assert re.search(r"quiet baseline pendingqu(?:ie|et|te)t\b", reopened), reopened
    conflict = read("conflict")
    for phrase in ("your pending edits", "pendinglocal", "remote version"):
        assert phrase in conflict, conflict
    assert re.search(r"independent remote\b.{0,60}\bchange\b", conflict), conflict
    print(f"SSH recovery passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix", help="Shared path prefix of offline, reopened and conflict frames")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.tesseract)
