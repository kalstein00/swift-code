import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { shared, setShared } from "herdr";

const key = "swiftcode.editor-settings";

function within(value, min, max, fallback) {
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

export function editorSettings() {
  const stored = shared(key) ?? {};
  return {
    fontSize: within(stored.fontSize, 10, 30, 14),
    tabSize: within(stored.tabSize, 1, 16, 2),
    hardTabs: stored.hardTabs === true,
    wrap: stored.wrap === true,
  };
}

export function renderEditorSettings(colors, settings, change) {
  const control = (id, label, patch, selected = false) => div().id(id)
    .px(8).py(5).rounded(4).cursor_pointer()
    .bg(selected ? colors.selected : colors.hover)
    .child(label).on_click((_event, cx) => {
      const next = { ...editorSettings(), ...patch };
      setShared(key, next);
      change(next, cx);
    });
  const step = (key, label, min, max, suffix = "") => {
    const value = settings[key];
    return h_flex().items_center().gap(6)
      .child(div().flex_1().child(`${label} ${value}${suffix}`))
      .when(value > min, (row) => row.child(control(`${key}-less`, "−", { [key]: value - 1 })))
      .when(value < max, (row) => row.child(control(`${key}-more`, "+", { [key]: value + 1 })));
  };
  return v_flex().gap(10)
    .child(step("fontSize", "Font size", 10, 30, " px"))
    .child(control("editor-wrap", `Word wrap ${settings.wrap ? "on" : "off"}`, { wrap: !settings.wrap }, settings.wrap))
    .child(step("tabSize", "Indent width", 1, 16))
    .child(h_flex().gap(6)
      .child(control("editor-indent-spaces", "Spaces", { hardTabs: false }, !settings.hardTabs))
      .child(control("editor-indent-tabs", "Tabs", { hardTabs: true }, settings.hardTabs)));
}

export function syntaxTheme(colors) {
  return {
    keyword: colors.accent,
    string: colors.ansi2,
    comment: colors.muted,
    function: colors.accent,
    type: colors.working,
    number: colors.working,
    constant: colors.working,
    variable: colors.foreground,
    operator: colors.foreground,
    punctuation: colors.foreground,
    boolean: colors.accent,
    "string.escape": colors.working,
  };
}
