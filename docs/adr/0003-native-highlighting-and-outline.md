# Use Herdr's native syntax highlighting and derive Outline from the active document

SwiftCode uses the language grammars built into Herdr's GPUI editor and maps their syntax colors to the active Herdr theme. Herdr App 0.1.20 exposes the current editor text and selection, while symbol discovery belongs to the mod. SwiftCode initially derives Markdown headings and C, C++, JavaScript, and Python function entries from the focused editor's current text so navigation follows unsaved changes.

[Herdr 0.1.20 highlighter](https://github.com/herdrdev/herdr-app/blob/v0.1.20/crates/herdr-shell/src/syntax.rs) · [Herdr 0.1.20 editor API](https://github.com/herdrdev/herdr-app/blob/v0.1.20/api/gpui-kit.d.ts)
