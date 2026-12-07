import { div } from "gpui-kit";
import { Input, InputState, v_flex, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { exec } from "herdr";
import { searchContents } from "./content-search.js";

export class ContentSearch {
  constructor(scope, openAtMatch) {
    this.scope = scope;
    this.openAtMatch = openAtMatch;
    this.input = InputState.new({ placeholder: "Search workspace…" });
    this.scroll = VirtualListScrollHandle.new();
    this.rows = [];
    this.selected = 0;
    this.includeHidden = true;
    this.generation = 0;
    this.message = "";
    this.input.on("change", (_event, cx) => this.refresh(cx));
    this.input.on("submit", (_event, cx) => this.open(this.rows[this.selected], cx));
  }

  invalidate() {
    this.generation++;
    this.rows = [];
  }

  dispose() {
    this.invalidate();
    this.input.release();
    this.scroll.release();
  }

  refresh(cx) {
    this.invalidate();
    const generation = this.generation;
    const query = this.input.value();
    this.selected = 0;
    this.message = query.trim() ? "Searching…" : "";
    cx.notify();
    if (!query.trim()) return;
    cx.spawn(async (cx) => {
      await cx.sleep(140);
      if (generation !== this.generation) return;
      try {
        const { files, partial } = await searchContents(exec, this.scope, query, this.includeHidden);
        if (generation !== this.generation) return;
        this.rows = files.flatMap((file) => file.matches.map((match) => ({ file, match })));
        this.message = partial ? "Showing partial results" : this.rows.length ? "" : "No matches";
      } catch {
        if (generation !== this.generation) return;
        this.message = "Could not search workspace. Check that ripgrep is available on this machine.";
      }
      cx.notify();
    });
  }

  open(row, cx) {
    const index = this.rows.indexOf(row);
    if (index < 0) return;
    this.selected = index;
    this.openAtMatch(row.file, row.match, cx);
    cx.notify();
  }

  key(event, cx) {
    if (event.key !== "up" && event.key !== "down") return;
    if (this.rows.length) {
      this.selected = Math.max(0, Math.min(this.rows.length - 1, this.selected + (event.key === "up" ? -1 : 1)));
      this.scroll.scroll_to_item(this.selected, "center");
    }
    cx.stop_propagation();
    cx.notify();
  }

  render(colors) {
    const rows = this.rows;
    return v_flex().flex_1().min_h(0).gap(6)
      .on_key_down((event, cx) => this.key(event, cx))
      .child(div().child("Search workspace"))
      .child(Input.new(this.input).px(6).py(4).bg(colors.background).border_1().border_color(colors.border))
      .child(div().id("content-search-hidden").px(6).py(2).cursor_pointer()
        .bg(this.includeHidden ? colors.selection : colors.raised)
        .child(this.includeHidden ? "Include hidden files ✓" : "Include hidden files")
        .on_click((_event, cx) => {
          this.includeHidden = !this.includeHidden;
          this.refresh(cx);
        }))
      .when(Boolean(this.message), (panel) => panel.child(div().text_color(colors.dim).child(this.message)))
      .child(v_virtual_list("content-search-results", rows.length, 46,
        (index) => `${rows[index].file.path}:${rows[index].match.line}`,
        (range) => rows.slice(range.start, range.end).map(({ file, match }, index) =>
          v_flex().h(46).w_full().px(5).cursor_pointer()
            .bg(range.start + index === this.selected ? colors.selection : colors.raised)
            .child(div().truncate().child(`${file.relative}:${match.line}`))
            .child(div().truncate().text_color(colors.dim).child(match.text.trim()))))
        .track_scroll(this.scroll).flex_1().min_h(0)
        .on_item_click((key, cx) => this.open(rows.find(({ file, match }) => `${file.path}:${match.line}` === key), cx)));
  }
}
