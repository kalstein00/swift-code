import { Editor, h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";

export function sourceButton(colors, id, label, action, { disabled = false, selected = false } = {}) {
  return div().id(id).px(7).py(4).rounded(4).text_size(13)
    .bg(selected ? colors.selected : colors.hover)
    .when(disabled, (item) => item.text_color(colors.dim))
    .when(!disabled, (item) => item.cursor_pointer().on_click(action))
    .child(label);
}

export function sourceHeader(colors, provider, busy, refresh, select) {
  return h_flex().items_center().justify_between().gap(4)
    .children([["git", "Git"], ["p4", "Perforce"]].map(([id, label]) =>
      sourceButton(colors, `source-${id}`, label, (_event, cx) => select(cx, id), { selected: id === provider })))
    .child(sourceButton(colors, `${provider}-refresh`, busy ? "Working…" : "Refresh",
      (_event, cx) => refresh(cx), { disabled: busy }));
}

export function sourceDiffView(editor, title, colors, close) {
  return v_flex().flex_1().min_w(0).min_h(0).h_full()
    .child(h_flex().p(9).gap(8).items_center().bg(colors.raised)
      .child(div().flex_1().min_w(0).truncate().tooltip(title).child(title))
      .child(div().id("source-close-diff").cursor_pointer().child("Close diff").on_click((_event, cx) => close(cx))))
    .child(div().flex_1().min_h(0).child(Editor.new(editor).size_full().bg(colors.surface)));
}

export function pathLabel(path) {
  return path.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
}
