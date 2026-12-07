import { functionEntries } from "./function-outline.js";
import { markdownOutline } from "./markdown-outline.js";
import { cpp, javascript, python } from "./vendor/lezer-parsers.js";

const parsers = [
  { extensions: ["c"], language: "C", parser: cpp },
  { extensions: ["h", "cc", "cpp", "cxx", "c++", "hh", "hpp", "hxx", "h++"], language: "C++", parser: cpp },
  { extensions: ["js", "mjs", "cjs"], language: "JavaScript", parser: javascript },
  { extensions: ["jsx"], language: "JSX", parser: javascript.configure({ dialect: "jsx" }) },
  { extensions: ["py", "pyi", "pyw"], language: "Python", parser: python },
];

export function outlineProvider(extension) {
  if (["md", "markdown", "mdown", "mkd", "mkdn"].includes(extension)) return markdownOutline;
  const source = parsers.find(({ extensions }) => extensions.includes(extension));
  if (!source) return null;
  return (text) => functionEntries(source.parser.parse(text), text, source.language);
}
