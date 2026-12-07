import { div } from "gpui-kit";
import { Input, InputState, v_flex } from "gpui-base";
import { exec } from "herdr";
import { matchFilenameBatches } from "./filename-matcher.js";
import { pagedFilenameRecords } from "./filename-pages.js";
import { isWindowsPath, listFolder } from "./files.js";
import { readRecentFiles, recordRecentFile } from "./recent-files.js";
import { hasOnlyRipgrepLoops, insideGitMetadata, ripgrepScope } from "./search-scope.js";
import { folderPrefix } from "./tree-folders.js";

const read = (key) => localStorage.getItem(key);
const write = (key, value) => localStorage.setItem(key, value);

export function rememberFile(root, path) {
  recordRecentFile(root, path, read, write);
}

async function enumerate(scope, current) {
  const { machine, folder } = scope;
  const windows = !machine && isWindowsPath(folder);
  const separator = windows ? "\\" : "/";
  if (insideGitMetadata(folder, windows)) return [];
  const args = ["--files", "--null", ...ripgrepScope(windows)];
  let output;
  try {
    output = await exec("rg", args, { on: machine, cwd: folder });
  } catch {
    // The file picker can enumerate projects even when ripgrep is absent.
  }
  const complete = output?.stdout === "" || output?.stdout.endsWith("\0");
  // Exec caps stdout at 8 MiB, including at record boundaries. Below this
  // conservative UTF-16 length ceiling every UTF-8 listing fits in the reply.
  const fits = complete && output.stdout.length < 2_000_000;
  if (output) {
    if (!current()) return [];
    const records = !fits ? await pagedFilenameRecords(scope, windows, args, current)
      : output.code < 2 || output.stdout || hasOnlyRipgrepLoops(output.stderr)
        ? output.stdout.split("\0")
        : null;
    if (!records) throw new Error(output.stderr || "Filename enumeration failed");
    const prefix = folderPrefix(folder, separator);
    return records.filter(Boolean).map((record) => {
      const relative = windows ? record.replaceAll("\\", "/") : record;
      const parts = relative.split("/");
      return { path: prefix + parts.join(separator), name: parts.pop(), folder: parts.join("/") };
    });
  }
  const files = [];
  const pending = [{ path: folder, relative: "" }];
  while (pending.length && current()) {
    const next = pending.pop();
    let directory;
    try {
      directory = await listFolder(next.path, machine);
    } catch (error) {
      if (!next.relative) throw error;
      continue;
    }
    const { path, entries } = directory;
    const prefix = folderPrefix(path, separator);
    for (const entry of entries) {
      if (entry.name === ".git" || /^\.swiftcode-filename-(?:[A-Za-z0-9]{10}|[0-9a-f]{32})$/.test(entry.name)) continue;
      const file = { path: prefix + entry.name, name: entry.name, folder: next.relative };
      if (entry.directory && !entry.link) {
        pending.push({ path: file.path, relative: next.relative ? next.relative + "/" + entry.name : entry.name });
      } else if (!entry.directory && !entry.targetUnknown) {
        files.push(file);
      }
    }
  }
  return files;
}

export class FilenamePicker {
  constructor(scope, close, open, cx) {
    this.scope = scope;
    this.close = close;
    this.open = open;
    this.input = InputState.new({ placeholder: "Search filenames…" });
    this.recent = readRecentFiles(scope, read);
    this.rows = this.recent;
    this.active = true;
    this.loading = true;
    this.files = [];
    this.index = 0;
    this.generation = 0;
    this.input.on("change", (_event, cx) => this.refresh(cx));
    this.input.on("submit", (_event, cx) => this.accept(this.rows[this.index], cx));
    this.input.focus();
    cx.spawn(async (cx) => {
      try {
        const files = await enumerate(scope, () => this.active);
        if (this.active) this.files = files;
      } catch {
        this.error = "Could not search filenames";
      }
      if (!this.active) return;
      this.loading = false;
      if (this.input.value().trim()) this.refresh(cx);
      else cx.notify();
    });
  }

  refresh(cx) {
    const query = this.input.value();
    const generation = ++this.generation;
    this.rows = query.trim() ? [] : this.recent;
    this.index = 0;
    cx.notify();
    if (!query.trim() || this.loading) return;
    cx.spawn(async (cx) => {
      const job = matchFilenameBatches(this.files, query);
      for (let step = job.next(); this.active && generation === this.generation; step = job.next()) {
        if (step.done) {
          this.rows = step.value.map(({ file }) => file);
          cx.notify();
          return;
        }
        await cx.sleep(0);
      }
    });
  }

  accept(file, cx) {
    if (!this.active || !file) return;
    this.close(cx);
    this.open(file, cx);
  }

  dismiss() {
    this.active = false;
    this.input.blur();
    this.input.release();
  }

  key(event, cx) {
    if (event.key === "escape") {
      this.close(cx);
    } else if (event.key === "down" || event.key === "up") {
      this.index = Math.max(0, Math.min(this.rows.length - 1, this.index + (event.key === "down" ? 1 : -1)));
    } else {
      return;
    }
    cx.stop_propagation();
    cx.notify();
  }

  render(colors) {
    const top = Math.max(0, this.index - 7);
    return v_flex().id("filename-picker").absolute().top(12).left(16).right(16).max_w(420).p(10).gap(4)
      .rounded(6).bg(colors.popover).border_1().border_color(colors.border)
      .on_key_down((event, cx) => this.key(event, cx))
      .child(div().child("Search filenames"))
      .child(Input.new(this.input).px(6).py(4).bg(colors.background).border_1().border_color(colors.border))
      .when(!this.rows.length, (panel) => panel.child(div().text_color(colors.dim).child(
        this.loading ? "Searching workspace…" : this.error ?? (this.input.value().trim() ? "No matching files" : "No recent files"),
      )))
      .children(this.rows.slice(top, top + 8).map((file, index) =>
        div().id(file.path).px(6).py(4).cursor_pointer()
          .bg(index + top === this.index ? colors.selection : colors.popover)
          .child(div().child(file.name))
          .child(div().truncate().text_color(colors.dim).child(file.folder || "."))
          .on_click((_event, cx) => this.accept(file, cx))));
  }
}
