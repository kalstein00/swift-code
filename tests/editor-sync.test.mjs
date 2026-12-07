import assert from "node:assert/strict";
import test from "node:test";
import { mirrorEdit, shiftSelection, textEdit } from "../mods/swiftcode/editor-sync.js";

test("identifies an edit without splitting a surrogate pair", () => {
  for (const [before, after] of [["a😀z", "a😁z"], ["a😀z", "a🀄z"], ["abc", "abXYc"], ["abc", "ac"]]) {
    const edit = textEdit(before, after);
    assert.equal(before.slice(0, edit.start) + edit.insert + before.slice(edit.end), after);
    assert.doesNotMatch(edit.insert, /^[\udc00-\udfff]|[\ud800-\udbff]$/);
  }
});

test("keeps an independent selection attached to its text", () => {
  assert.deepEqual(shiftSelection({ start: 6, end: 9 }, textEdit("AAA\nBBmatch", "A\nBBmatch")), { start: 4, end: 7 });
  const editor = {
    text: "selected\nlast",
    range: { start: 0, end: 8 },
    selected_range() { return this.range; },
    set_selected_range(range) { this.range = range; },
    replace(text) {
      this.text = this.text.slice(0, this.range.start) + text + this.text.slice(this.range.end);
    },
  };
  mirrorEdit(editor, editor.text, "selected\nchanged");
  assert.equal(editor.text, "selected\nchanged");
  assert.deepEqual(editor.range, { start: 0, end: 8 });
});

test("uses the typing caret to distinguish edits in repeated text", () => {
  const inserted = textEdit("aaaX", "aaaaX", 1);
  assert.deepEqual(inserted, { start: 0, end: 0, insert: "a" });
  assert.deepEqual(shiftSelection({ start: 1, end: 3 }, inserted), { start: 2, end: 4 });
  assert.deepEqual(textEdit("aaaaX", "aaaX", 1), { start: 1, end: 2, insert: "" });
});
