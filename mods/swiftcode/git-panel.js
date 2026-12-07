import { Editor, EditorState, h_flex, Input, InputState, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { GitSource } from "./git-source.js";

function pathLabel(path) {
  return path.replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
}

export class GitPanel {
  constructor(scope) {
    this.source = new GitSource(scope);
    this.entries = [];
    this.message = InputState.new({ placeholder: "Commit message" });
    this.busy = false;
    this.disposed = false;
  }

  run(cx, action) {
    if (this.busy || this.disposed) return;
    this.busy = true;
    this.error = "";
    this.notice = "";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await action(cx);
      } catch (error) {
        this.error = error.message;
      } finally {
        this.busy = false;
        if (!this.disposed) cx.notify();
      }
    });
  }

  refresh(cx) {
    this.run(cx, () => this.readStatus());
  }

  async readStatus() {
    const entries = await this.source.status();
    if (this.disposed) return;
    this.entries = entries;
    if (this.selected) {
      const { path, staged } = this.selected;
      const entry = entries.find((item) => item.path === path && (staged ? item.staged : item.changed));
      if (entry) await this.readDiff(entry, staged);
      else this.closeDiff();
    }
  }

  async readDiff(entry, staged) {
    const text = await this.source.diff(entry, staged);
    if (this.disposed) return;
    this.selected = { path: entry.path, staged };
    const value = text || "No textual diff";
    if (this.diff) {
      if (this.diff.value() !== value) this.diff.set_value(value);
    } else {
      this.diff = EditorState.new({ value, readonly: true, language: "diff" });
    }
  }

  closeDiff() {
    this.diff?.release();
    this.diff = null;
    this.selected = null;
  }

  inspect(entry, staged, cx) {
    this.run(cx, async () => {
      this.closeDiff();
      await this.readDiff(entry, staged);
    });
  }

  toggleStage(entry, staged, cx) {
    this.run(cx, async () => {
      if (staged) await this.source.unstage(entry);
      else await this.source.stage(entry);
      await this.readStatus();
    });
  }

  commit(cx) {
    const message = this.message.value().trim();
    if (!message || !this.entries.some((entry) => entry.staged)) return;
    this.run(cx, async () => {
      try {
        this.notice = await this.source.commit(message, this.entries);
        if (!this.disposed) this.message.set_value("");
      } finally {
        await this.readStatus();
      }
    });
  }

  dispose() {
    this.disposed = true;
    this.closeDiff();
    this.message.release();
  }

  render(colors) {
    const button = (id, label, action, disabled = this.busy) => div().id(id)
      .px(7).py(4).rounded(4).text_size(13).bg(colors.hover)
      .when(disabled, (item) => item.text_color(colors.dim))
      .when(!disabled, (item) => item.cursor_pointer().on_click(action))
      .child(label);
    const group = (label, entries, staged) => v_flex().gap(3)
      .child(div().py(3).font_semibold().child(label))
      .children(entries.map((entry) => {
        const name = entry.oldPath
          ? `${pathLabel(entry.oldPath)} → ${pathLabel(entry.path)}`
          : pathLabel(entry.path);
        const id = `${staged}:${entry.path}`;
        const selected = this.selected?.path === entry.path && this.selected.staged === staged;
        return h_flex().id(id).w_full().min_w(0).items_center().gap(4)
          .when(selected, (row) => row.bg(colors.selected))
          .child(div().id(`diff:${id}`).flex_1().min_w(0).py(5).px(3)
            .cursor_pointer().tooltip(name).child(div().truncate().child(name))
            .on_click((_event, cx) => this.inspect(entry, staged, cx)))
          .when(!entry.unmerged, (row) => row.child(button(
            `stage:${id}`, staged ? "Unstage" : "Stage", (_event, cx) => this.toggleStage(entry, staged, cx),
          )));
      }));
    const staged = this.entries.filter((entry) => entry.staged && !entry.unmerged);
    const changed = this.entries.filter((entry) => entry.changed && !entry.unmerged);
    const conflicts = this.entries.filter((entry) => entry.unmerged);
    return v_flex().flex_1().min_h(0).gap(6)
      .child(h_flex().items_center().justify_between().child("Git")
        .child(button("git-refresh", this.busy ? "Working…" : "Refresh", (_event, cx) => this.refresh(cx))))
      .when(Boolean(this.error), (panel) => panel.child(div().text_color(colors.blocked).child(this.error)))
      .when(Boolean(this.notice), (panel) => panel.child(div().child(this.notice)))
      .when(Boolean(this.source.root) && !this.entries.length && !this.busy,
        (panel) => panel.child(div().text_color(colors.dim).child("No Git changes")))
      .child(v_flex().flex_1().min_h(0).id("git-changes").overflow_y_scroll()
        .when(conflicts.length > 0, (list) => list.child(group("Conflicts", conflicts, false)))
        .when(staged.length > 0, (list) => list.child(group("Staged", staged, true)))
        .when(changed.length > 0, (list) => list.child(group("Changes", changed, false))))
      .when(staged.length > 0 && !conflicts.length, (panel) => panel
        .child(Input.new(this.message))
        .child(button("git-commit", "Commit", (_event, cx) => this.commit(cx))));
  }

  renderDiff(colors, close) {
    const { path, staged } = this.selected;
    return v_flex().flex_1().min_w(0).min_h(0).h_full()
      .child(h_flex().p(9).gap(8).items_center().bg(colors.raised)
        .child(div().flex_1().min_w(0).truncate().child(`${staged ? "Staged" : "Working tree"} · ${pathLabel(path)}`))
        .child(div().id("git-close-diff").cursor_pointer().child("Close diff").on_click((_event, cx) => close(cx))))
      .child(div().flex_1().min_h(0).child(
        Editor.new(this.diff).size_full().bg(colors.surface),
      ));
  }
}
