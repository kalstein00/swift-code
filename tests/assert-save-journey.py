"""Check native save/close states captured alongside independent owner reads."""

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

    assert "shortcut" in read("shortcut")
    prompt = read("prompt")
    for label in ("save changes", "discard", "cancel", "tempedit"):
        assert label in prompt, prompt
    cancelled = read("cancelled")
    assert "tempedit" in cancelled and "save changes" not in cancelled, cancelled
    for step in ("discarded", "closed"):
        text = read(step)
        assert "select a file" in text and "tempedit" not in text, text
    reopened = read("reopened")
    assert re.search(r"shortcut\s+savedclose", reopened) and "tempedit" not in reopened, reopened
    print(f"Save and close UI passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix", help="Shared path prefix of six native save journey captures")
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.tesseract)
