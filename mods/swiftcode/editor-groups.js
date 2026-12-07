import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { EditorTabs } from "./editor-tabs.js";

export class EditorGroups {
  constructor(machine, settings, syntax) {
    this.machine = machine;
    this.settings = settings;
    this.syntax = syntax;
    this.documents = new Map();
    this.groups = [];
    this.selected = this.addGroup();
  }

  addGroup() {
    const group = new EditorTabs(this.machine, this.settings, this.syntax, this.documents, (cx) => {
      if (this.selected === group) return;
      this.selected = group;
      cx.notify();
    }, () => this.selected === group);
    this.groups.push(group);
    return group;
  }

  get active() { return this.selected.active; }

  open(...args) { this.selected.open(...args); }
  save(tab, cx) { tab?.group.save(tab, cx); }
  outline(tab) { return this.selected.outline(tab); }
  navigateOutline(tab, entry, cx) { this.selected.navigateOutline(tab, entry, cx); }

  applySettings(settings) {
    this.settings = settings;
    for (const group of this.groups) group.applySettings(settings);
  }

  applySyntax(syntax) {
    this.syntax = syntax;
    for (const group of this.groups) group.applySyntax(syntax);
  }

  split(direction, cx) {
    const active = this.active;
    this.direction = direction;
    if (this.groups.length === 1) {
      const group = this.addGroup();
      this.selected = group;
      if (active) group.open({ path: active.path, name: active.name }, true, cx);
    }
    cx.notify();
  }

  render(colors) {
    const control = (direction, label) => div().id(`split-${direction}`).px(7).py(4)
      .text_size(12).rounded(4).cursor_pointer().bg(this.direction === direction ? colors.selected : colors.raised)
      .hover((style) => style.bg(colors.hover)).child(label)
      .on_click((_event, cx) => this.split(direction, cx));
    const stacked = this.direction === "down";
    const groups = (stacked ? v_flex() : h_flex())
      .flex_1().w_full().min_h(0).min_w(0).items_stretch().gap(2).bg(colors.border)
      .children(this.groups.map((group, index) =>
        group.render(colors, `editor-group-${index}`, group === this.selected, stacked, this.direction === "right")));
    return v_flex().h_full().flex_1().min_h(0).min_w(0)
      .child(h_flex().gap(4).px(6).py(3).bg(colors.raised)
        .child(control("right", "Split right")).child(control("down", "Split down")))
      .child(groups);
  }
}
