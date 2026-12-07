import { Editor, EditorState, h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { readTextFile } from "herdr";

export class EditorTabs {
  constructor(machine) {
    this.machine = machine;
    this.tabs = new Map();
    this.pending = new Map();
    this.active = null;
    this.preview = null;
    this.selection = 0;
    this.error = "";
  }

  open(file, keep, cx, focus = true, opened = () => {}, location = null) {
    const selection = ++this.selection;
    const existing = this.tabs.get(file.path);
    this.error = "";
    if (existing) {
      if (keep) this.keep(existing);
      this.select(existing, focus);
      if (location) this.navigate(existing, location);
      opened(file.path);
      cx.notify();
      return;
    }
    const pending = this.pending.get(file.path);
    if (pending) {
      pending.keep ||= keep;
      pending.selection = selection;
      pending.focus = focus;
      pending.opened = opened;
      pending.location = location;
      return;
    }
    const request = { selection, keep, focus, opened, location };
    this.pending.set(file.path, request);
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(file.path, { on: this.machine });
        if (text === null) throw new Error("File unavailable");
        const current = request.selection === this.selection;
        if (!current && !request.keep) return;
        const tab = this.createTab(file, text, request.keep);
        if (!tab.kept) {
          if (this.preview) {
            this.tabs.delete(this.preview.path);
            this.preview.editor.release();
          }
          this.preview = tab;
        }
        this.tabs.set(file.path, tab);
        if (current) {
          this.select(tab, request.focus);
          if (request.location) this.navigate(tab, request.location);
        }
        request.opened(file.path);
      } catch {
        if (request.selection === this.selection) this.error = `Could not open ${file.name}`;
      } finally {
        this.pending.delete(file.path);
        cx.notify();
      }
    });
  }

  navigate(tab, match) {
    const text = tab.editor.value();
    let offset = 0;
    for (let line = 1; line < match.line; line++) {
      const next = text.indexOf("\n", offset);
      if (next < 0) {
        this.error = "The match changed. Search again.";
        return;
      }
      offset = next + 1;
    }
    const end = text.indexOf("\n", offset);
    const line = text.slice(offset, end < 0 ? text.length : end).replace(/\r$/, "");
    if (line !== match.text) {
      this.error = "The match changed. Search again.";
      return;
    }
    tab.editor.set_selected_range({ start: offset + match.start, end: offset + match.end });
  }

  createTab(file, text, kept) {
    const editor = EditorState.new({ value: text });
    const tab = { ...file, original: text, editor, kept, dirty: false };
    editor.on("change", (_event, cx) => {
      tab.dirty = editor.value() !== tab.original;
      this.keep(tab);
      cx.notify();
    });
    return tab;
  }

  keep(tab) {
    tab.kept = true;
    if (this.preview === tab) this.preview = null;
  }

  select(tab, focus = true) {
    this.active = tab;
    if (focus) tab.editor.focus();
  }

  render(colors) {
    const view = v_flex().h_full().flex_1().min_w(0).min_h(0);
    if (this.tabs.size) {
      const strip = h_flex().w_full().bg(colors.raised).overflow_x_scroll();
      for (const tab of this.tabs.values()) {
        strip.child(div().id(tab.path).px(12).py(9).cursor_pointer()
          .bg(tab === this.active ? colors.background : colors.raised)
          .child(`${tab.name}${tab.dirty ? " *" : tab.kept ? "" : " (Preview)"}`)
          .on_click((_event, cx) => {
            this.selection++;
            this.error = "";
            this.select(tab);
            cx.notify();
          }));
      }
      view.child(strip);
    }
    if (this.error) view.child(div().p(10).child(this.error));
    if (this.active) view.child(div().flex_1().min_h(0).child(Editor.new(this.active.editor).size_full()));
    else if (!this.error) view.child(div().p(16).text_color(colors.dim).child("Select a file to open it"));
    return view;
  }
}
