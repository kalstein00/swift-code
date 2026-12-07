import assert from "node:assert/strict";
import test from "node:test";
import { markdownOutline } from "../mods/swiftcode/markdown-outline.js";

test("finds heading levels and UTF-16 offsets in the current Markdown text", () => {
  const text = "😀 Intro\r\n\r\n  # Top ##\r\n\r\nSetext\r\n------\r\n\r\n###### Bottom\r\n";
  assert.deepEqual(markdownOutline(text), [
    { label: "Top", level: 1, offset: text.indexOf("# Top") },
    { label: "Setext", level: 2, offset: text.indexOf("Setext") },
    { label: "Bottom", level: 6, offset: text.indexOf("######") },
  ]);
  const pending = `Extra line\n\n${text.replace("Top", "Renamed")}`;
  assert.deepEqual(markdownOutline(pending)[0], {
    label: "Renamed", level: 1, offset: pending.indexOf("# Renamed"),
  });
});

test("ignores heading-like content in fences, comments, and indented code", () => {
  const text = [
    "~~~~md", "# Excluded", "~~~", "## Still excluded", "~~~~", "",
    "<!--", "# Excluded", "-->", "", "    # Indented", "",
    "#not-a-heading", "####### Too many hashes", "",
    "<div>", "# Excluded", "</div>", "",
  ].join("\n");
  assert.deepEqual(markdownOutline(text), []);
});

test("includes headings in containers and jumps past link definitions", () => {
  const text = "> # Quoted\n\n- ## Nested\n\n[ref]: /url\nTitle\n-----\n";
  assert.deepEqual(markdownOutline(text), [
    { label: "Quoted", level: 1, offset: text.indexOf("# Quoted") },
    { label: "Nested", level: 2, offset: text.indexOf("## Nested") },
    { label: "Title", level: 2, offset: text.indexOf("Title") },
  ]);
});

test("finds quoted Setext text after references and retains empty headings", () => {
  const text = "> [r]: /url\n> Title\n> -----\n\n#";
  assert.deepEqual(markdownOutline(text), [
    { label: "Title", level: 2, offset: text.indexOf("Title") },
    { label: "Untitled heading", level: 1, offset: text.indexOf("#") },
  ]);
});
