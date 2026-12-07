const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function utf8Encode(text) {
  const uri = encodeURIComponent(text);
  const bytes = new Uint8Array(uri.length);
  let length = 0;
  for (let index = 0; index < uri.length; index++) {
    if (uri[index] === "%") {
      bytes[length++] = Number.parseInt(uri.slice(index + 1, index + 3), 16);
      index += 2;
    } else {
      bytes[length++] = uri.charCodeAt(index);
    }
  }
  return bytes.subarray(0, length);
}

export function utf8Decode(bytes) {
  const escaped = [];
  for (const byte of bytes) escaped.push("%" + byte.toString(16).padStart(2, "0"));
  return decodeURIComponent(escaped.join(""));
}

export function base64Encode(bytes) {
  let text = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    text += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)]
      + (index + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : "=")
      + (index + 2 < bytes.length ? alphabet[c & 63] : "=");
  }
  return text;
}

export function base64Decode(text) {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) {
    throw new Error("Invalid base64");
  }
  const bytes = new Uint8Array(text.length / 4 * 3 - (text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0));
  for (let index = 0, offset = 0; index < text.length; index += 4) {
    const a = alphabet.indexOf(text[index]);
    const b = alphabet.indexOf(text[index + 1]);
    const c = alphabet.indexOf(text[index + 2]);
    const d = alphabet.indexOf(text[index + 3]);
    bytes[offset++] = (a << 2) | (b >> 4);
    if (c >= 0) bytes[offset++] = (b << 4) | (c >> 2);
    if (d >= 0) bytes[offset++] = (c << 6) | d;
  }
  return bytes;
}
