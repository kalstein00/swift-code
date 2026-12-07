import { Editor, EditorState, h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { readTextFile } from "herdr";
import { ChangedOnDisk, saveDocument } from "./document-write.js";
import { outlineProvider } from "./document-outline.js";
import { mirrorEdit } from "./editor-sync.js";

function firstDifferingLine(pending, remote) {
  const localLines = pending.split("\n");
  const remoteLines = remote.split("\n");
  let line = 0;
  while (line < localLines.length && localLines[line] === remoteLines[line]) line++;
  return line === localLines.length && line === remoteLines.length ? null : line + 1;
}

function textForSave(tab, text) {
  return tab.original.includes("\r\n") && !tab.original.replace(/\r\n/g, "").includes("\n")
    ? text.replace(/\r?\n/g, "\r\n") : text;
}

export class EditorTabs {
  constructor(machine, settings, syntax, documents, activate, isSelected) {
    this.machine = machine;
    this.settings = settings;
    this.syntax = syntax;
    this.documents = documents;
    this.activate = activate;
    this.isSelected = isSelected;
    this.tabs = new Map();
    this.pending = new Map();
    this.active = null;
    this.preview = null;
    this.selection = 0;
    this.error = "";
    this.closing = null;
  }

  open(file, keep, cx, focus = true, opened = () => {}, location = null) {
    const selection = ++this.selection;
    const existing = this.tabs.get(file.path);
    this.error = "";
    if (existing) {
      if (keep) this.keep(existing);
      this.select(existing, focus);
      if (location) this.navigate(existing, location);
      opened(file.path);
      cx.notify();
      return;
    }
    const pending = this.pending.get(file.path);
    if (pending) {
      pending.keep ||= keep;
      pending.selection = selection;
      pending.focus = focus;
      pending.opened = opened;
      pending.location = location;
      return;
    }
    const request = { selection, keep, focus, opened, location };
    this.pending.set(file.path, request);
    cx.spawn(async (cx) => {
      try {
        const text = this.documents.get(file.path)?.original ?? await readTextFile(file.path, { on: this.machine });
        if (text === null) throw new Error("File unavailable");
        const current = request.selection === this.selection;
        if (!current && !request.keep) return;
        const tab = this.createTab(file, text, request.keep);
        if (!tab.kept) {
          if (this.preview) {
            this.tabs.delete(this.preview.path);
            this.release(this.preview);
          }
          this.preview = tab;
        }
        this.tabs.set(file.path, tab);
        if (current) {
          this.select(tab, request.focus);
          if (request.location) this.navigate(tab, request.location);
        }
        request.opened(file.path);
      } catch {
        if (request.selection === this.selection) this.error = `Could not open ${file.name}`;
      } finally {
        this.pending.delete(file.path);
        cx.notify();
      }
    });
  }

  navigate(tab, match) {
    const text = tab.editor.value();
    let offset = 0;
    for (let line = 1; line < match.line; line++) {
      const next = text.indexOf("\n", offset);
      if (next < 0) {
        this.error = "The match changed. Search again.";
        return;
      }
      offset = next + 1;
    }
    const end = text.indexOf("\n", offset);
    const line = text.slice(offset, end < 0 ? text.length : end).replace(/\r$/, "");
    if (line !== match.text) {
      this.error = "The match changed. Search again.";
      return;
    }
    tab.editor.set_selected_range({ start: offset + match.start, end: offset + match.end });
  }

  outline(tab) {
    if (!tab?.outlineProvider || tab.conflict) return [];
    const text = tab.editor.value();
    if (tab.outline?.text !== text) tab.outline = { text, entries: tab.outlineProvider(text) };
    return tab.outline.entries;
  }

  navigateOutline(tab, entry, cx) {
    if (tab !== this.active || !this.outline(tab).includes(entry)) return;
    tab.editor.focus();
    tab.editor.set_selected_range({ start: entry.offset, end: entry.offset });
    cx.notify();
  }

  createTab(file, text, kept) {
    const extension = file.name.match(/\.([^.]+)$/)?.[1].toLowerCase();
    const language = extension === "txt" ? undefined : extension ?? file.name;
    let document = this.documents.get(file.path);
    const tab = { ...file, language, outlineProvider: outlineProvider(extension),
      kept: kept || Boolean(document && document.text !== document.savedText), group: this,
      get dirty() { return this.document.text !== this.document.savedText; } };
    this.createEditor(tab, document?.text ?? text);
    if (!document) {
      const value = tab.editor.value();
      document = { original: text, text: value, savedText: value, views: new Set() };
      this.documents.set(file.path, document);
    }
    tab.document = document;
    document.views.add(tab);
    return tab;
  }

  createEditor(tab, text) {
    const editor = EditorState.new({
      value: text, language: tab.language, syntax: this.syntax,
      soft_wrap: this.settings.wrap, tab_size: this.settings.tabSize, hard_tabs: this.settings.hardTabs,
    });
    tab.editor = editor;
    editor.on("focus", (_event, cx) => {
      tab.focused = true;
      this.activate(cx);
    });
    editor.on("blur", () => { tab.focused = false; });
    editor.on("change", (_event, cx) => {
      const document = tab.document;
      if (document.syncing || tab.editor !== editor) return;
      const value = editor.value();
      if (value === document.text) return;
      const caret = editor.selected_range().end;
      document.text = value;
      document.syncing = true;
      try {
        for (const view of document.views) {
          view.group.keep(view);
          if (view !== tab) {
            const before = view.editor.value();
            if (before !== value) mirrorEdit(view.editor, before, value, caret);
            if (view.conflict) {
              view.conflict.pending = textForSave(document, value);
              view.conflict.localEditor.set_value(view.conflict.pending);
            }
          }
        }
      } finally {
        document.syncing = false;
      }
      cx.notify();
    });
  }

  applySettings(settings) {
    const previous = this.settings;
    this.settings = settings;
    for (const { editor } of this.tabs.values()) {
      if (settings.wrap !== previous.wrap) editor.set_soft_wrap(settings.wrap);
      if (settings.tabSize !== previous.tabSize || settings.hardTabs !== previous.hardTabs) {
        editor.set_tab_size(settings.tabSize, settings.hardTabs);
      }
    }
  }

  applySyntax(syntax) {
    this.syntax = syntax;
    for (const tab of this.tabs.values()) {
      if (!tab.language) continue;
      const { editor, focused } = tab;
      const selection = editor.selected_range();
      // Herdr accepts a syntax palette only at creation time.
      this.createEditor(tab, editor.value());
      tab.editor.set_selected_range(selection);
      if (tab === this.active && focused && !tab.conflict) tab.editor.focus();
      editor.release();
    }
  }

  keep(tab) {
    tab.kept = true;
    if (this.preview === tab) this.preview = null;
  }

  select(tab, focus = true) {
    this.active = tab;
    if (focus && this.isSelected()) tab.editor.focus();
  }

  save(tab, cx, closeAfter = false) {
    if (!tab) return;
    const document = tab.document;
    if (document.saving) {
      if (closeAfter || !document.queuedSave?.closeAfter) document.queuedSave = { tab, closeAfter };
      return;
    }
    if (!tab.dirty) {
      if (closeAfter) {
        this.remove(tab);
        cx.notify();
      }
      return;
    }
    const text = document.text;
    const value = textForSave(document, text);
    document.saving = true;
    this.error = "";
    cx.notify();
    cx.spawn(async (cx) => {
      let saved = false;
      try {
        let alreadySaved = false;
        if (this.machine) {
          const remote = await readTextFile(tab.path, { on: this.machine });
          alreadySaved = remote === value;
          if (!alreadySaved && remote !== document.original) {
            this.showConflict(tab, remote);
            return;
          }
        }
        if (!alreadySaved) await saveDocument(this.machine, tab.path, document.original, value);
        document.original = value;
        document.savedText = text;
        for (const view of document.views) view.group.dismissConflict(view);
        saved = true;
        if (closeAfter && !tab.dirty) this.remove(tab);
      } catch (error) {
        if (error instanceof ChangedOnDisk) {
          try {
            const remote = await readTextFile(tab.path, { on: this.machine });
            this.showConflict(tab, remote);
            return;
          } catch {
            // Keep the pending text even if the owner disconnects again.
          }
        }
        this.error = `Could not save ${tab.name}. Your edits are still open.`;
      } finally {
        document.saving = false;
        const queued = document.queuedSave;
        document.queuedSave = null;
        if (saved && queued && document.views.has(queued.tab)) {
          queued.tab.group.save(queued.tab, cx, queued.closeAfter || (queued.tab === tab && closeAfter));
        }
        cx.notify();
      }
    });
  }

  showConflict(tab, remote) {
    this.dismissConflict(tab);
    const pending = textForSave(tab.document, tab.document.text);
    const localEditor = EditorState.new({ value: pending, readonly: true, soft_wrap: true });
    const remoteEditor = EditorState.new({ value: remote ?? "", readonly: true, soft_wrap: true });
    tab.conflict = { remote, pending, localEditor, remoteEditor };
  }

  dismissConflict(tab) {
    if (!tab.conflict) return;
    tab.conflict.localEditor.release();
    tab.conflict.remoteEditor.release();
    tab.conflict = null;
  }

  close(tab, cx) {
    if (tab.document.saving || this.closing) return;
    if (tab.dirty && tab.document.views.size === 1) this.closing = tab;
    else this.remove(tab);
    cx.notify();
  }

  remove(tab) {
    const tabs = [...this.tabs.values()];
    const index = tabs.indexOf(tab);
    const replacement = tabs[index + 1] ?? tabs[index - 1] ?? null;
    this.tabs.delete(tab.path);
    if (this.preview === tab) this.preview = null;
    if (this.closing === tab) this.closing = null;
    if (this.active === tab) {
      this.selection++;
      this.active = replacement;
      if (this.isSelected()) replacement?.editor.focus();
    }
    this.release(tab);
  }

  release(tab) {
    this.dismissConflict(tab);
    tab.document.views.delete(tab);
    if (!tab.document.views.size) this.documents.delete(tab.path);
    tab.editor.release();
  }

  renderConflict(tab, colors) {
    const { remote, pending, localEditor, remoteEditor } = tab.conflict;
    const difference = remote === null ? null : firstDifferingLine(pending, remote);
    const endingsOnly = remote !== null && difference !== null
      && pending.replace(/\r\n/g, "\n") === remote.replace(/\r\n/g, "\n");
    const message = remote === null ? "Remote file is missing"
      : difference === null ? "Both versions have the same text"
        : endingsOnly ? `Line endings differ at line ${difference}`
        : `Remote file changed · first difference at line ${difference}`;
    const pane = (label, state) => v_flex().flex_1().min_w(0).min_h(0).h_full()
      .child(div().px(8).py(5).bg(colors.raised).child(label))
      .child(div().flex_1().min_h(0).child(Editor.new(state).size_full()));
    return v_flex().flex_1().min_h(0)
      .child(h_flex().p(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).child(message))
        .child(div().id("dismiss-conflict").flex_none().rounded(4).px(7).py(4).bg(colors.raised).cursor_pointer()
          .child("Back to editing").on_click((_event, cx) => {
            this.dismissConflict(tab);
            tab.editor.focus();
            cx.notify();
          })))
      .child(h_flex().flex_1().min_h(0).gap(2)
        .child(pane("Your pending edits", localEditor))
        .child(pane("Remote version", remoteEditor)));
  }

  renderClosePrompt(colors) {
    const tab = this.closing;
    const action = (label, handle) => div().id(`close-${label}`).px(10).py(6)
      .rounded(4).bg(colors.raised).cursor_pointer().on_click((_event, cx) => {
        if (tab.document.saving) return;
        handle(cx);
      }).child(label);
    return v_flex().p(12).gap(6).bg(colors.popover)
      .child(div().child(`Save changes to ${tab.name}?`))
      .child(h_flex().gap(6)
        .child(action(tab.document.saving ? "Saving…" : "Save", (cx) => this.save(tab, cx, true)))
        .child(action("Discard", (cx) => { this.remove(tab); cx.notify(); }))
        .child(action("Cancel", (cx) => {
          this.closing = null;
          this.active?.editor.focus();
          cx.notify();
        })));
  }

  render(colors, id, selected, stacked, narrow) {
    const view = v_flex().id(id).flex_1().min_w(0).min_h(0).overflow_hidden()
      .when(stacked, (group) => group.w_full())
      .when(!stacked, (group) => group.h_full())
      .bg(colors.surface)
      .border_t_1().border_color(selected ? colors.accent : colors.border)
      .on_mouse_down("left", (_event, cx) => this.activate(cx));
    if (this.tabs.size) {
      const strip = h_flex().w_full().bg(colors.raised).overflow_x_scroll();
      for (const tab of this.tabs.values()) {
        const label = `${tab.name}${tab.dirty ? " *" : tab.kept ? "" : " (Preview)"}`;
        strip.child(h_flex().id(tab.path).items_center()
          .bg(tab === this.active ? colors.surface : colors.raised)
          .child(div().id(`select:${tab.path}`).pl(10).py(9).cursor_pointer()
          .when(narrow, (item) => item.max_w(160).truncate().tooltip(label))
          .child(label)
          .on_click((_event, cx) => {
            this.activate(cx);
            this.selection++;
            this.error = "";
            this.select(tab);
            cx.notify();
          }))
          .child(div().id(`close:${tab.path}`).px(7).py(9).cursor_pointer()
            .child("×").on_click((_event, cx) => this.close(tab, cx))));
      }
      view.child(strip);
    }
    if (this.error) view.child(div().p(10).child(this.error));
    if (this.closing) view.child(this.renderClosePrompt(colors));
    if (this.active?.conflict) view.child(this.renderConflict(this.active, colors));
    else if (this.active) view.child(div().flex_1().min_h(0)
      .child(Editor.new(this.active.editor).size_full().bg(colors.surface).text_size(this.settings.fontSize)));
    else if (!this.error) view.child(div().p(16).text_color(colors.dim).child("Select a file to open it"));
    return view;
  }
}
