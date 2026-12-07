import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { P4Source } from "./p4-source.js";
import { SourcePanel } from "./source-panel.js";
import { pathLabel, sourceButton, sourceDiffView, sourceHeader } from "./source-control-view.js";

export class P4Panel extends SourcePanel {
  constructor(scope) {
    super();
    this.source = new P4Source(scope);
    this.files = [];
    this.pending = [];
    this.change = null;
    this.loaded = false;
  }

  async readStatus() {
    this.loaded = false;
    const { files, pending } = await this.source.status();
    if (this.disposed) return;
    this.files = files;
    this.pending = pending;
    this.loaded = true;
    if (!pending.some(({ change }) => change === this.change)) this.change = null;
    if (this.selected) {
      const entry = this.openFiles().find(({ path }) => path === this.selected.path);
      if (entry) await this.readDiff(entry);
      else this.closeDiff();
    }
  }

  refresh(cx) {
    this.run(cx, () => this.readStatus());
  }

  openFiles() {
    return this.change ? this.files.filter(({ change }) => change === this.change) : [];
  }

  choose(change, cx) {
    if (this.busy || this.change === change) return;
    this.change = change;
    this.closeDiff();
    this.refresh(cx);
  }

  open(action, entry, cx) {
    const change = this.change;
    if (!change || !this.loaded) return;
    this.run(cx, async () => {
      await this.source.open(action, entry, change);
      await this.readStatus();
    });
  }

  inspect(entry, cx) {
    this.run(cx, async () => {
      this.closeDiff();
      await this.readDiff(entry);
    });
  }

  async readDiff(entry) {
    const revision = this.diffRevision;
    this.showDiff(entry, await this.source.diff(entry), revision);
  }

  submit(cx) {
    const entries = this.openFiles();
    if (!entries.length || !this.loaded) return;
    const change = this.change;
    this.run(cx, async () => {
      try {
        const number = await this.source.submit(change, entries);
        this.notice = `Submitted #${number}`;
        this.closeDiff();
      } finally {
        await this.readStatus();
      }
    });
  }

  render(colors, selectSource) {
    const button = (id, label, action, disabled = this.busy || !this.loaded) =>
      sourceButton(colors, id, label, action, { disabled });
    const groupLabel = (label) => div().font_semibold().py(4).child(label);
    const fileLabel = (entry) => div().flex_1().min_w(0).truncate()
      .tooltip(pathLabel(entry.path)).child(pathLabel(entry.path));
    const open = this.openFiles();
    const available = this.files.filter((entry) => !entry.change);
    const files = v_flex().flex_1().min_h(0).id("p4-files").overflow_y_scroll().gap(4);
    if (this.change) {
      files.child(groupLabel(`Opened in #${this.change}`))
        .when(!open.length, (section) => section.child(div().text_color(colors.dim).child("No opened files")))
        .children(open.map((entry) => h_flex().id(`p4-diff:${entry.path}`)
          .gap(5).px(3).py(4).items_center().cursor_pointer()
          .bg(this.selected?.path === entry.path ? colors.selected : colors.raised)
          .child(fileLabel(entry)).child(div().text_size(13).child(entry.action))
          .on_click((_event, cx) => this.inspect(entry, cx))))
        .child(groupLabel("Workspace files"))
        .children(available.map((entry) => {
          const actions = entry.untracked ? [["add", "Add"]] : [["edit", "Edit"], ["delete", "Delete"]];
          return h_flex().id(`p4-available:${entry.path}`).gap(5).items_center().child(fileLabel(entry))
            .children(actions.map(([action, label]) => button(
              `p4-${action}:${entry.path}`, label, (_event, cx) => this.open(action, entry, cx),
            )));
        }));
    }
    return v_flex().flex_1().min_h(0).gap(6)
      .child(sourceHeader(colors, "p4", this.busy, (cx) => this.refresh(cx), selectSource))
      .when(Boolean(this.error), (panel) => panel.child(div().text_color(colors.blocked).child(this.error)))
      .when(Boolean(this.notice), (panel) => panel.child(div().child(this.notice)))
      .when(Boolean(this.source.connection), (panel) => panel.child(
        div().text_color(colors.dim).truncate().child(this.source.connection.clientName),
      ))
      .child(groupLabel("Pending changelists"))
      .child(v_flex().id("p4-changelists").max_h(112).overflow_y_scroll().gap(3)
        .children(this.pending.map(({ change, desc }) => {
          const label = `#${change} ${desc?.trim().split("\n")[0] ?? ""}`;
          return div().id(`p4-change:${change}`).px(5).py(4).rounded(4).cursor_pointer()
            .bg(this.change === change ? colors.selected : colors.raised).tooltip(label)
            .child(div().truncate().child(label)).on_click((_event, cx) => this.choose(change, cx));
        })))
      .when(!this.pending.length && !this.error && !this.busy,
        (panel) => panel.child(div().text_color(colors.dim).child("Create a numbered changelist in Perforce")))
      .when(!this.change && this.pending.length > 0,
        (panel) => panel.child(div().text_color(colors.dim).child("Select a changelist")))
      .child(files)
      .when(open.length > 0, (panel) => panel.child(button(
        "p4-submit", `Submit #${this.change}`, (_event, cx) => this.submit(cx),
      )));
  }

  renderDiff(colors, close) {
    const { path, action } = this.selected;
    return sourceDiffView(this.diff, `#${this.change} · ${action} · ${pathLabel(path)}`, colors, close);
  }
}
