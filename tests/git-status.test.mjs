import assert from "node:assert/strict";
import test from "node:test";
import { parseGitStatus, stagedFingerprint, treeFingerprint } from "../mods/swiftcode/git-status.js";

test("status preserves literal paths, stage identity, renames and conflicts", () => {
  const status = [
    "1 MM N... 100644 100644 100644 head staged leading space.txt",
    "2 R. N... 100644 100644 100644 head rename R100 new\nname.txt",
    "old name.txt",
    "u UU N... 100644 100644 100644 100644 base ours theirs conflict.txt",
    "? :(glob)*.txt",
    "",
  ].join("\0");
  const [modified, renamed, conflict, newFile] = parseGitStatus(status);
  assert.equal(modified.path, "leading space.txt");
  assert.equal(modified.staged && modified.changed, true);
  assert.equal(modified.index, "staged");
  assert.equal(renamed.path, "new\nname.txt");
  assert.equal(renamed.oldPath, "old name.txt");
  assert.equal(conflict.unmerged, true);
  assert.equal(conflict.path, "conflict.txt");
  assert.equal(newFile.path, ":(glob)*.txt");
  assert.equal(newFile.untracked, true);
});

test("stage fingerprints reject a different index and ignore unstaged edits", () => {
  const output = "1 M. N... 100644 100644 100644 head staged Alpha.txt\0";
  const entries = parseGitStatus(output);
  assert.equal(stagedFingerprint(entries), stagedFingerprint(parseGitStatus(output + "? Beta.txt\0")));
  assert.notEqual(stagedFingerprint(entries), stagedFingerprint(parseGitStatus(output.replace("staged", "other"))));
  assert.throws(() => parseGitStatus(output.slice(0, -1)), /incomplete/);
});

test("tree validation represents a rename as delete and add and a copy as only add", () => {
  const status = parseGitStatus([
    "2 R. N... 100644 100644 100644 abc def R100 renamed",
    "former",
    "2 C. N... 100644 100644 100644 abc abc C100 copy",
    "source",
    "",
  ].join("\0"));
  const raw = [
    ":000000 100644 000 abc A", "copy",
    ":100644 000000 abc 000 D", "former",
    ":000000 100644 000 def A", "renamed",
    "",
  ].join("\0");
  assert.equal(stagedFingerprint(status), treeFingerprint(raw));
});
