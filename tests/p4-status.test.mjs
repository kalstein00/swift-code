import assert from "node:assert/strict";
import test from "node:test";
import { encodeP4Path, openedFingerprint, parseP4Records, relativeP4Path, reviewedP4Form } from "../mods/swiftcode/p4-status.js";

test("Parses tagged records and respects the selected root on each platform", () => {
  assert.deepEqual(parseP4Records('{"change":"8"}\r\n{"action":"edit"}\n'), [{ change: "8" }, { action: "edit" }]);
  assert.equal(relativeP4Path("C:\\Projects\\App", "c:\\projects\\app\\notes.txt", true), "notes.txt");
  assert.equal(relativeP4Path("/repo/App", "/repo/App-copy/notes.txt", false), null);
  assert.equal(relativeP4Path("/repo/App", "/repo/app/notes.txt", false), null);
  assert.equal(encodeP4Path("a@#%*.txt"), "a%40%23%25%2A.txt");
});

test("Validates the complete numbered changelist action set regardless of output order", () => {
  const edit = { depotFile: "//depot/dir/A", action: "edit", type: "text" };
  const add = { depotFile: "//depot/dir/B", action: "add", type: "text" };
  const outside = { depotFile: "//depot/other/C", action: "add", type: "text" };
  assert.equal(openedFingerprint([edit, add]), openedFingerprint([add, edit]));
  assert.notEqual(openedFingerprint([edit, add]), openedFingerprint([edit, add, outside]));
  assert.notEqual(openedFingerprint([edit, add]), openedFingerprint([edit, { ...add, action: "delete" }]));
});

test("The submitted form restricts Files to reviewed paths and retains other fields", () => {
  const form = "Change:\t42\r\n\r\nFiles:\r\n\t//depot/a\r\n\t//depot/unreviewed\r\n\r\nDescription:\r\n\tKeep this\r\n";
  const exact = reviewedP4Form(form, [{ depotFile: "//depot/a" }]);
  assert.equal(exact, "Change:\t42\n\nFiles:\n\t//depot/a\n\nDescription:\n\tKeep this\n");
  assert.throws(() => reviewedP4Form(form, [{ depotFile: "//depot/line\nbreak" }]), /cannot be represented/);
  assert.throws(() => reviewedP4Form(form + "\nStream:\t//streams/main\n", []), /open Perforce stream spec/);
});
