"""Check native Git diff, staged selection, restage, and commit captures."""

import argparse
import csv
import io
import subprocess


def verify(prefix, client, tesseract):
    left, right = {"windows": (527, 784), "linux": (420, 627)}[client]

    def read(step, low, high):
        output = subprocess.run(
            [tesseract, f"{prefix}-{step}.png", "stdout", "--psm", "11", "tsv"],
            check=True, capture_output=True, encoding="utf-8",
        ).stdout
        rows = csv.DictReader(io.StringIO(output), delimiter="\t")
        return " ".join(row["text"].lower() for row in rows
                        if row["text"] and low <= int(row["left"]) < high)

    assert "alpha intended change" in read("alpha", right, right + 530)
    assert "beta independent edit" in read("beta", right, right + 530)
    for step, count in (("both", 2), ("unstaged", 1), ("restaged", 2), ("staged", 1)):
        sidebar = read(step, left, right)
        assert sidebar.count("unstage") == count, (step, sidebar)
    assert "alpha intended change" in read("staged", right, right + 530)
    committed = read("committed", left, right)
    assert "committed" in committed and "beta.txt" in committed and "alpha.txt" not in committed, committed
    print(f"Git journey passed: {prefix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix")
    parser.add_argument("client", choices=["windows", "linux"])
    parser.add_argument("--tesseract", default="tesseract")
    args = parser.parse_args()
    verify(args.prefix, args.client, args.tesseract)
