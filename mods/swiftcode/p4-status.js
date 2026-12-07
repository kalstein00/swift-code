export function parseP4Records(output) {
  return output.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
}

export function encodeP4Path(path) {
  return path.replace(/[%@#*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function relativeP4Path(root, path, windows) {
  const normalize = (value) => windows ? value.replace(/\\/g, "/") : value;
  const prefix = normalize(root).replace(/\/+$/, "") + "/";
  const candidate = normalize(path);
  const matches = windows ? candidate.toLowerCase().startsWith(prefix.toLowerCase()) : candidate.startsWith(prefix);
  return matches ? candidate.slice(prefix.length) : null;
}

export function openedFingerprint(records) {
  return JSON.stringify(records.filter((record) => record.depotFile)
    .map(({ depotFile, action, type }) => [depotFile, action, type]).sort());
}

export function reviewedP4Form(raw, entries) {
  const paths = entries.map(({ depotFile }) => depotFile);
  if (paths.some((path) => !path.startsWith("//") || /[\r\n\t]/.test(path))) {
    throw new Error("A file path cannot be represented in the Perforce submit form");
  }
  const lines = raw.split(/\r?\n/);
  const stream = lines.findIndex((line) => /^Stream:/.test(line));
  if (stream >= 0 && (lines[stream].slice("Stream:".length).trim() || /^[\t ]+\S/.test(lines[stream + 1]))) {
    throw new Error("Use the terminal to submit an open Perforce stream spec");
  }
  const start = lines.findIndex((line) => /^Files:[\t ]*$/.test(line));
  const files = ["Files:", ...paths.map((path) => `\t${path}`)];
  if (start < 0) return [...lines, ...files, ""].join("\n");
  let end = start + 1;
  while (end < lines.length && /^[\t ]/.test(lines[end])) end++;
  lines.splice(start, end - start, ...files);
  return lines.join("\n");
}
