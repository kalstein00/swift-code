import { Parser } from "./vendor/commonmark.js";

const parser = new Parser();

function headingLabel(heading) {
  const parts = [];
  const walker = heading.walker();
  for (let event = walker.next(); event; event = walker.next()) {
    if (!event.entering) continue;
    const { node } = event;
    if (node.type === "text" || node.type === "code") parts.push(node.literal);
    if (node.type === "softbreak" || node.type === "linebreak") parts.push(" ");
  }
  return parts.join("").trim();
}

export function markdownOutline(text) {
  const offsets = [0];
  for (const lineBreak of text.matchAll(/\r\n|\r|\n/g)) {
    offsets.push(lineBreak.index + lineBreak[0].length);
  }
  const entries = [];
  const walker = parser.parse(text).walker();
  for (let event = walker.next(); event; event = walker.next()) {
    const { node } = event;
    if (!event.entering || node.type !== "heading") continue;
    const [[line, column]] = node.sourcepos;
    const start = offsets[line - 1];
    const titleColumn = node.swiftCodeTitleLine
      ? text.slice(start, offsets[line]).lastIndexOf(node.swiftCodeTitleLine) : -1;
    entries.push({
      label: headingLabel(node) || "Untitled heading",
      level: node.level,
      offset: start + (titleColumn < 0 ? column - 1 : titleColumn),
    });
  }
  return entries;
}
