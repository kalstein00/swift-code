import { EditorState } from "gpui-base";

export class SourcePanel {
  constructor() {
    this.busy = false;
    this.disposed = false;
    this.diffRevision = 0;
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

  showDiff(selection, text, revision) {
    if (this.disposed || revision !== this.diffRevision) return;
    this.selected = selection;
    const value = text || "No textual diff";
    if (this.diff) {
      if (this.diff.value() !== value) this.diff.set_value(value);
    } else {
      this.diff = EditorState.new({ value, readonly: true, language: "diff" });
    }
  }

  closeDiff() {
    this.diffRevision++;
    this.diff?.release();
    this.diff = null;
    this.selected = null;
  }

  dispose() {
    this.disposed = true;
    this.closeDiff();
  }
}
