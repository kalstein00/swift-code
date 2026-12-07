import { View, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { checking, exec, home, nextCommand, props, theme } from "herdr";
import { EditorGroups } from "./editor-groups.js";
import { isWindowsPath } from "./files.js";
import { Explorer } from "./explorer.js";
import { FilenamePicker, rememberFile } from "./filename-picker.js";
import { ContentSearch } from "./content-search-view.js";
import { editorSettings, renderEditorSettings, syntaxTheme } from "./editor-settings.js";
import { renderOutline } from "./outline-view.js";
import { GitPanel } from "./git-panel.js";
import { P4Panel } from "./p4-panel.js";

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
    this.editorTabs = new EditorGroups(this.machine, editorSettings(), syntaxTheme(theme()));
    this.workspaceFocus = cx.focus_handle();
    this.picker = null;
    this.contentSearch = null;
    this.sourceControl = null;
    this.sourceProvider = "git";
    this.explorer = new Explorer(this.machine, (...args) => this.openFile(...args), cx);
    this.folder.on("submit", (_event, cx) => this.selectFolder(cx));
    this.folder.on("focus", () => { this.folderFocused = true; });
    this.folder.on("blur", () => { this.folderFocused = false; });
    if (!checking()) {
      this.explorer.openRoot(this.root, cx);
      this.explorer.watch(cx);
      cx.spawn(async () => {
        for (;;) {
          if (await nextCommand() === "focus") {
            (this.sourceDiff() ?? this.editorTabs.active?.editor ?? this.workspaceFocus).focus();
          }
        }
      });
    }
  }

  fileScope() {
    return { machine: this.machine, folder: this.explorer.root?.listing?.path ?? this.root };
  }

  openFile(file, keep, cx, focus, location) {
    if (this.activity === "Source Control") this.sourceControl?.closeDiff();
    const scope = this.fileScope();
    this.editorTabs.open(file, keep, cx, focus, (path) => rememberFile(scope, path), location);
  }

  openContentSearch(cx) {
    const scope = this.fileScope();
    if (!scope.folder) return;
    this.picker?.close(cx, false);
    this.contentSearch ??= new ContentSearch(scope, (file, match, cx) =>
      this.openFile(file, false, cx, true, match));
    this.activity = "Search";
    this.contentSearch.input.focus();
    cx.notify();
  }

  openFilenamePicker(cx) {
    const scope = this.fileScope();
    if (this.picker || !scope.folder) return;
    const origin = this.explorer.focus.is_focused() ? this.explorer.focus
      : this.folderFocused ? this.folder : this.sourceDiff() ?? this.editorTabs.active?.editor ?? this.workspaceFocus;
    this.picker = new FilenamePicker(scope, (cx, restoreFocus = true) => {
      this.picker.dismiss();
      this.picker = null;
      if (restoreFocus) origin.focus();
      cx.notify();
    }, (file, cx) => this.openFile(file, false, cx, true), cx);
    cx.notify();
  }

  sourceDiff() {
    return this.activity === "Source Control" ? this.sourceControl?.diff : null;
  }

  openSourceControl(cx, provider = this.sourceProvider) {
    const scope = this.fileScope();
    if (!scope.folder) return;
    this.activity = "Source Control";
    if (provider !== this.sourceProvider) {
      this.sourceControl?.dispose();
      this.sourceControl = null;
      this.sourceProvider = provider;
    }
    this.sourceControl ??= provider === "p4" ? new P4Panel(scope) : new GitPanel(scope);
    this.sourceControl.refresh(cx);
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
        this.picker?.close(cx, false);
        this.contentSearch?.dispose();
        this.contentSearch = null;
        this.sourceControl?.dispose();
        this.sourceControl = null;
        this.root = resolved;
        this.explorer.openRoot(this.root, cx);
        if (this.activity === "Search") this.openContentSearch(cx);
        if (this.activity === "Source Control") this.openSourceControl(cx);
      } catch {
        this.folderError = "Could not open folder";
      } finally {
        this.selecting = false;
        cx.notify();
      }
    });
  }

  refreshEditors(colors, cx) {
    const syntax = syntaxTheme(colors);
    const settings = editorSettings();
    if (this.refreshingEditors || (
      JSON.stringify(this.editorTabs.syntax) === JSON.stringify(syntax)
      && JSON.stringify(this.editorTabs.settings) === JSON.stringify(settings)
    )) return;
    // Native editor entities can be created only outside render.
    this.refreshingEditors = true;
    cx.timer.after(1, (cx) => {
      try {
        const nextSyntax = syntaxTheme(theme());
        this.editorTabs.applySettings(editorSettings());
        if (JSON.stringify(this.editorTabs.syntax) !== JSON.stringify(nextSyntax)) {
          this.editorTabs.applySyntax(nextSyntax);
        }
      } finally {
        this.refreshingEditors = false;
      }
      cx.notify();
    });
  }

  render(cx) {
    const colors = theme();
    if (!checking()) this.refreshEditors(colors, cx);
    const tab = this.editorTabs.active;
    const diff = this.sourceDiff();
    const heading = (label) => div().font_semibold().child(label);
    const panel = () => v_flex().w(218).gap(10).p(12).bg(colors.raised);
    const button = (id, label, action, selected = false) =>
      div().id(id).px(9).py(7).rounded(4).cursor_pointer()
        .bg(selected ? colors.hover : colors.raised)
        .hover((style) => style.bg(colors.hover))
        .on_click(action).child(label);
    return h_flex().size_full().relative().items_start().bg(colors.background).text_color(colors.foreground)
      .track_focus(this.workspaceFocus).on_key_down((event, cx) => {
        if (event.keystroke === "ctrl-p") this.openFilenamePicker(cx);
        else if (event.keystroke === "ctrl-shift-f") this.openContentSearch(cx);
        else if (event.keystroke === "ctrl-s" && !diff) this.editorTabs.save(this.editorTabs.active, cx);
        else return;
        cx.stop_propagation();
      })
      .child(v_flex().h_full().gap(4).p(6).bg(colors.raised)
        .children(activities.map((activity) => button(activity, activity, (_event, cx) => {
          if (activity === "Search") this.openContentSearch(cx);
          else if (activity === "Source Control") this.openSourceControl(cx);
          else {
            this.activity = activity;
            cx.notify();
          }
        }, this.activity === activity))))
      .child(panel().h_full()
        .child(heading(this.activity))
        .child(div().text_color(colors.dim).child(this.machine ?? "This computer"))
        .child(div().child(this.root || "Home"))
        .child(Input.new(this.folder))
        .child(button("workspace-select-folder", this.selecting ? "Opening…" : "Open folder", (_event, cx) => this.selectFolder(cx)))
        .child(div().child(this.folderError))
        .when(this.activity === "File Explorer", (sidebar) => sidebar.child(this.explorer.render(colors)))
        .when(this.activity === "Settings", (sidebar) => sidebar.child(
          renderEditorSettings(colors, this.editorTabs.settings, (settings, cx) => {
            this.editorTabs.applySettings(settings);
            cx.notify();
          }),
        ))
        .when(this.activity === "Source Control" && Boolean(this.sourceControl),
          (sidebar) => sidebar.child(this.sourceControl.render(colors, (cx, provider) =>
            this.openSourceControl(cx, provider))))
        .when(this.activity === "Search" && Boolean(this.contentSearch),
          (sidebar) => sidebar.child(this.contentSearch.render(colors))))
      .child(diff ? this.sourceControl.renderDiff(colors, (cx) => {
        this.sourceControl.closeDiff();
        (this.editorTabs.active?.editor ?? this.workspaceFocus).focus();
        cx.notify();
      }) : this.editorTabs.render(colors))
      .child(panel().h_full().child(heading("Outline")).child(renderOutline(
        tab, diff ? [] : this.editorTabs.outline(tab), colors,
        (tab, entry, cx) => this.editorTabs.navigateOutline(tab, entry, cx),
      )))
      .when(Boolean(this.picker), (workspace) => workspace.child(this.picker.render(colors)));
  }
}
