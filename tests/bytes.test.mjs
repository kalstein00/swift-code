import assert from "node:assert/strict";
import { test } from "node:test";
import { base64Decode, base64Encode, utf8Decode, utf8Encode } from "../mods/swiftcode/bytes.js";

test("round-trips text and binary pages without the host Buffer implementation", () => {
  for (const text of ["", "A", "AB", "ABC", "한글 🙂\r\n\0".repeat(20000)]) {
    const encoded = base64Encode(utf8Encode(text));
    assert.equal(encoded, Buffer.from(text).toString("base64"));
    assert.equal(utf8Decode(base64Decode(encoded)), text);
  }
  assert.throws(() => base64Decode("a==="), /Invalid base64/);
});
