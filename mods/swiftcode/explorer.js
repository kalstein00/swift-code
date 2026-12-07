import { div } from "gpui-kit";
import { h_flex, v_flex, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { isWindowsPath, listFolder } from "./files.js";
import {
  ancestorDirectoryIds, isOpenTreeFolder, makeEntry, openedTreeFolders, releaseEntry,
  retainEntry, setFolderListing, setFolderOpen,
} from "./tree-folders.js";
import { treeRows } from "./tree-rows.js";

export class Explorer {
  constructor(machine, openFile, cx) {
    this.machine = machine;
    this.openFile = openFile;
    this.focus = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.selected = null;
    this.root = null;
  }

  openRoot(path, cx) {
    const root = makeEntry(path, "", true);
    this.root = root;
    this.selected = null;
    this.refresh(root, cx);
  }

  watch(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        await cx.sleep(2000);
        const root = this.root;
        if (!root) continue;
        for (const folder of openedTreeFolders(root)) {
          if (this.root !== root) break;
          await this.load(folder, root, cx);
        }
      }
    });
  }

  refresh(folder, cx) {
    const root = this.root;
    cx.spawn((cx) => this.load(folder, root, cx));
  }

  async load(folder, root, cx) {
    if (folder.request || !isOpenTreeFolder(folder, root)) return;
    const request = {};
    folder.request = request;
    try {
      const { path, entries } = await listFolder(folder.path, this.machine);
      if (this.root !== root || folder.request !== request || !isOpenTreeFolder(folder, root)) return;
      const windows = isWindowsPath(path);
      const identity = windows ? path.toLowerCase() : path;
      const wasUnavailable = folder.unavailable;
      folder.unavailable = false;
      if (ancestorDirectoryIds(folder).includes(identity)) {
        if (folder.listing?.status !== "cycle" || wasUnavailable) {
          setFolderListing(folder, { status: "cycle" });
          this.reconcileSelection(root);
          cx.notify();
        }
        return;
      }
      const before = folder.listing?.entries;
      if (folder.listing?.identity === identity && before?.length === entries.length && before.every(
        (entry, index) => entry.name === entries[index].name
          && entry.directory === entries[index].directory && entry.link === entries[index].link
          && entry.targetUnknown === entries[index].targetUnknown,
      )) {
        if (wasUnavailable) cx.notify();
        return;
      }
      setFolderListing(folder, { status: "ready", path, identity, entries }, windows ? "\\" : "/");
      this.reconcileSelection(root);
      cx.notify();
    } catch {
      if (this.root === root && folder.request === request && isOpenTreeFolder(folder, root) && !folder.unavailable) {
        folder.unavailable = true;
        if (!folder.listing) setFolderListing(folder, { status: "error" });
        cx.notify();
      }
    } finally {
      if (folder.request === request) folder.request = null;
    }
  }

  select(entry) {
    if (entry === this.selected) return;
    releaseEntry(this.selected);
    this.selected = retainEntry(entry);
  }

  reconcileSelection(root) {
    if (this.selected && treeRows(root).indexOf(this.selected) < 0) this.selected = null;
  }

  toggle(entry, cx) {
    setFolderOpen(entry, !entry.open);
    if (entry.open) this.refresh(entry, cx);
  }

  handleKey(key, cx) {
    const rows = treeRows(this.root);
    const index = rows.indexOf(this.selected);
    const entry = rows.rowAt(index)?.entry;
    if (["up", "down", "home", "end"].includes(key)) {
      const step = key === "up" || key === "end" ? -1 : 1;
      const start = index < 0 || key === "home" || key === "end"
        ? (step > 0 ? 0 : rows.length - 1)
        : index + step;
      for (let next = start; next >= 0 && next < rows.length; next += step) {
        const selection = rows.rowAt(next)?.entry;
        if (!selection) continue;
        this.select(selection);
        this.scroll.scroll_to_item(next, "center");
        break;
      }
    } else if ((key === "right" || key === "enter") && entry?.directory && !entry.open) {
      this.toggle(entry, cx);
    } else if (key === "enter" && entry && !entry.directory) {
      this.openFile(entry, false, cx, false);
    } else if (key === "left" && entry?.directory && entry.open) {
      this.toggle(entry, cx);
    } else if (key === "left" && entry?.parent && entry.parent !== this.root) {
      this.select(entry.parent);
      this.scroll.scroll_to_item(rows.indexOf(entry.parent), "center");
    } else {
      return;
    }
    cx.stop_propagation();
    cx.notify();
  }

  render(colors) {
    const root = this.root;
    const rows = treeRows(root);
    const unavailable = root && openedTreeFolders(root).some((folder) => folder.unavailable);
    const visible = new Map();
    const messages = { cycle: "Directory link cycle", error: "Could not list folder", empty: "Empty folder" };
    const renderRow = (row) => {
      const entry = row.entry;
      if (!entry) {
        return div().px(6).child(messages[row.status]);
      }
      return h_flex().h(26).w_full().pl(6 + row.depth * 13).gap(4).items_center()
        .cursor_pointer().bg(entry === this.selected ? colors.hover : colors.raised)
        .hover((style) => style.bg(colors.hover))
        .child(div().w(12).child(entry.directory ? (entry.open ? "▾" : "▸") : ""))
        .child(div().min_w(0).truncate().child(entry.name));
    };
    const layout = v_virtual_list("file-explorer-tree", rows.length, 26,
      (index) => rows.rowAt(index).key,
      (range) => {
        visible.clear();
        const elements = [];
        for (let index = range.start; index < range.end; index++) {
          const row = rows.rowAt(index);
          visible.set(row.key, row);
          elements.push(renderRow(row));
        }
        return elements;
      })
      .flex_1().min_h(0).w_full().track_scroll(this.scroll)
      .on_item_click((key, cx) => {
        const row = visible.get(key);
        const entry = row?.entry;
        if (!entry || this.root !== root || entry.parent.listing !== row.listing
            || !isOpenTreeFolder(entry.parent, root)) return;
        this.focus.focus();
        this.select(entry);
        if (entry.directory) {
          if (this.clickCount === 1) this.toggle(entry, cx);
        } else {
          this.openFile(entry, this.clickCount >= 2, cx, false);
        }
        cx.notify();
      });
    return v_flex().flex_1().min_h(0)
      .track_focus(this.focus).on_key_down((event, cx) => this.handleKey(event.key, cx))
      .on_mouse_down("left", (event) => { this.clickCount = event.click_count; })
      .when(Boolean(unavailable), (panel) => panel.child(div().text_color(colors.dim).child("Live updates unavailable")))
      .child(layout);
  }
}
