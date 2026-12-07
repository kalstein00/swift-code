import { View, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, exec, home, props, theme } from "herdr";
import { EditorTabs } from "./editor-tabs.js";
import { isWindowsPath, workspaceFiles } from "./files.js";

const activities = ["File Explorer", "Search", "Source Control", "Settings"];

export default class SwiftCode extends View {
  init(_props, cx) {
    const workspace = props() ?? {};
    this.machine = workspace.machine ?? null;
    this.root = workspace.folder || (this.machine ? "" : home());
    this.activity = activities[0];
    this.folder = InputState.new({ value: this.root, placeholder: "Absolute folder path" });
    this.folderError = "";
    this.selecting = false;
    this.files = [];
    this.filesError = "";
    this.fileListing = 0;
    this.editorTabs = new EditorTabs(this.machine);
    this.folder.on("submit", (_event, cx) => this.selectFolder(cx));
    if (!checking()) this.refreshFiles(cx);
  }

  refreshFiles(cx) {
    const root = this.root;
    const listing = ++this.fileListing;
    this.files = [];
    this.filesError = "";
    cx.spawn(async (cx) => {
      try {
        const files = await workspaceFiles(root, this.machine);
        if (listing === this.fileListing) this.files = files;
      } catch {
        if (listing === this.fileListing) this.filesError = "Could not list files";
      }
      cx.notify();
    });
  }

  selectFolder(cx) {
    const folder = this.folder.value();
    if (!folder || this.selecting) return;
    const windowsPath = !this.machine && isWindowsPath(folder);
    if (!windowsPath && !folder.startsWith("/")) {
      this.folderError = "Enter an absolute folder path";
      cx.notify();
      return;
    }
    this.selecting = true;
    this.folderError = "";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const result = await exec(
          windowsPath ? "powershell.exe" : "sh",
          windowsPath
            ? ["-NoProfile", "-Command", "[Console]::Write((Get-Location).Path)"]
            : ["-c", "pwd -P"],
          { on: this.machine, cwd: folder },
        );
        const resolved = windowsPath ? result.stdout : result.stdout.replace(/\n$/, "");
        if (result.code !== 0 || !resolved) throw new Error();
        this.root = resolved;
        this.refreshFiles(cx);
      } catch {
        this.folderError = "Could not open folder";
      } finally {
        this.selecting = false;
        cx.notify();
      }
    });
  }

  render() {
    const colors = theme();
    const heading = (label) => div().font_semibold().child(label);
    const panel = () => v_flex().w(218).gap(10).p(12).bg(colors.raised);
    const button = (id, label, action, selected = false) =>
      div().id(id).px(9).py(7).rounded(4).cursor_pointer()
        .bg(selected ? colors.hover : colors.raised)
        .hover((style) => style.bg(colors.hover))
        .on_click(action).child(label);
    return h_flex().size_full().items_start().bg(colors.background).text_color(colors.foreground)
      .child(v_flex().h_full().gap(4).p(6).bg(colors.raised)
        .children(activities.map((activity) => button(activity, activity, (_event, cx) => {
          this.activity = activity;
          cx.notify();
        }, this.activity === activity))))
      .child(panel().h_full()
        .child(heading(this.activity))
        .child(div().text_color(colors.dim).child(this.machine ?? "This computer"))
        .child(div().child(this.root || "Home"))
        .child(Input.new(this.folder))
        .child(button("workspace-select-folder", this.selecting ? "Opening…" : "Open folder", (_event, cx) => this.selectFolder(cx)))
        .child(div().child(this.folderError))
        .when(this.activity === "File Explorer", (sidebar) => sidebar
          .child(div().child(this.filesError))
          .child(v_flex().flex_1().min_h(0).overflow_y_scroll()
            .children(this.files.map((file) => button(file.path, file.name, (event, cx) =>
              this.editorTabs.open(file, event.click_count >= 2, cx)))))))
      .child(this.editorTabs.render(colors))
      .child(panel().h_full().child(heading("Outline")));
  }
}
