import { v_flex } from "gpui-base";
import { div } from "gpui-kit";

export function renderOutline(tab, entries, colors, navigate) {
  const outline = v_flex().id("outline-entries").min_h(0).overflow_y_scroll();
  if (!entries.length) {
    return outline.child(div().text_color(colors.dim).child("No outline entries"));
  }
  return outline.children(entries.map((entry) => div().id(`${tab.path}:${entry.offset}`)
    .pl(5 + ((entry.level ?? 1) - 1) * 9).pr(4).py(4).rounded(4).cursor_pointer()
    .tooltip(entry.label)
    .hover((style) => style.bg(colors.hover))
    .child(div().truncate().child(entry.label))
    .on_click((_event, cx) => navigate(tab, entry, cx))));
}
