import assert from "node:assert/strict";
import test from "node:test";
import { outlineProvider } from "../mods/swiftcode/document-outline.js";

function entries(extension, text) {
  return outlineProvider(extension)(text).map(({ label, offset }) => [label, text.slice(offset).split("\n")[0]]);
}

test("C distinguishes a prototype and definition from a pointer and calls", () => {
  const text = "int (*callback)(int);\nint proto(int);\nint defined(void) { return proto(1); }\n";
  assert.deepEqual(entries("c", text), [
    ["proto(int)", "proto(int);"],
    ["defined(void)", "defined(void) { return proto(1); }"],
  ]);
});

test("C++ keeps class, namespace and parameters for duplicate names", () => {
  const text = "namespace N {\nstruct A {\n int same(int n);\n};\nstruct B {\n int same(double n);\n};\n}\n";
  assert.deepEqual(entries("hpp", text), [
    ["N::A::same(int n)", "same(int n);"],
    ["N::B::same(double n)", "same(double n);"],
  ]);
});

test("JavaScript reparses the renamed and moved method in unsaved text", () => {
  const text = "const free = () => 1;\nclass A {\n same() {}\n}\nclass B {\n same() {}\n}\n";
  assert.deepEqual(entries("js", text), [
    ["free", "free = () => 1;"],
    ["A.same", "same() {}"],
    ["B.same", "same() {}"],
  ]);
  const pending = "\n\n" + text.replace("same()", "renamed()");
  const method = outlineProvider("js")(pending)[1];
  assert.equal(method.label, "A.renamed");
  assert.equal(method.offset, pending.indexOf("renamed"));
});

test("Python qualifies methods and keeps unsupported files empty", () => {
  const text = "def free(): pass\nclass A:\n    def same(self): pass\nclass B:\n    async def same(self): pass\n";
  assert.deepEqual(entries("py", text), [
    ["free", "def free(): pass"],
    ["A.same", "def same(self): pass"],
    ["B.same", "async def same(self): pass"],
  ]);
  assert.equal(outlineProvider("rs"), null);
});
