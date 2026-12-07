import { hasOnlyRipgrepLoops, insideGitMetadata, ripgrepScope } from "./search-scope.js";
import { isWindowsPath } from "./files.js";

const MAX_RESULT_RECORDS = 3000;
const SEARCH_OUTPUT_LIMIT = 4194304;

// Leave room for stderr and base64 encoding inside Herdr's 8 MiB exec response.
const REMOTE_SEARCH = `
  rg_command=$(command -v rg)
  if [ -z "$rg_command" ] && [ -x "$HOME/.local/bin/rg" ]; then
    rg_command=$HOME/.local/bin/rg
  fi
  if [ -z "$rg_command" ]; then
    printf 'cannot start rg: program not found\\n' >&2
    exit 127
  fi
  {
    "$rg_command" "$@"
    printf '\\nswifttree-rg-exit:%s\\n' "$?" >&2
  } | { stdbuf -o0 head -c ${SEARCH_OUTPUT_LIMIT} && cat >/dev/null; }
`;

async function runSearch(exec, root, args) {
  if (!root.machine && isWindowsPath(root.folder)) return exec("rg", args, { cwd: root.folder });

  const result = await exec("sh", ["-c", REMOTE_SEARCH, "sh", ...args], { on: root.machine, cwd: root.folder });
  return remoteStatus(result);
}

function remoteStatus(result) {
  if (result.code !== 0) throw new Error(result.stderr.trim() || "Remote ripgrep launch failed.");
  // The draining pipeline reports its own status; rg's status follows its stderr.
  const status = result.stderr.match(/\nswifttree-rg-exit:(\d+)\n$/);
  if (!status) throw new Error("Missing remote ripgrep exit status.");
  return { code: Number(status[1]), stdout: result.stdout, stderr: result.stderr.slice(0, status.index) };
}

function characterOffset(text, byteOffset) {
  if (byteOffset === 0) return 0;
  const firstNonAscii = text.search(/[^\x00-\x7f]/);
  if (firstNonAscii < 0 || byteOffset <= firstNonAscii) return Math.min(byteOffset, text.length);

  let bytes = firstNonAscii;
  let offset = firstNonAscii;
  while (offset < text.length && bytes < byteOffset) {
    const codePoint = text.codePointAt(offset);
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
    offset += codePoint > 0xffff ? 2 : 1;
  }
  return offset;
}

function searchArguments(root, query, includeHidden) {
  const windows = !root.machine && !root.folder.startsWith("/");
  const args = [...ripgrepScope(windows, includeHidden), "--no-mmap", "--json", "--fixed-strings", "--ignore-case"];
  args.push("--regexp", query, "--", root.folder);
  return args;
}

function completedSearchStatus(result) {
  return result.code === 2 && hasOnlyRipgrepLoops(result.stderr) ? { ...result, code: 0 } : result;
}

function createContentResults(root) {
  const linuxPath = root.machine || root.folder.startsWith("/");
  const confirmed = new Map();
  const pending = new Map();
  let complete = false;
  let count = 0;
  function accept(record) {
    if (!record || count++ >= MAX_RESULT_RECORDS) return false;
    const { type, data } = JSON.parse(record);
    if (type === "summary") {
      complete = true;
      return false;
    }
    if (type === "end") {
      const path = data.path.text;
      const file = pending.get(path);
      // The end record is where ripgrep reports late binary detection.
      if (file && data.binary_offset == null) confirmed.set(path, file);
      pending.delete(path);
      return Boolean(file && data.binary_offset == null);
    }
    if (type !== "match") return false;
    const path = data.path.text;
    const text = data.lines.text?.replace(/\r?\n$/, "");
    const match = data.submatches[0];
    if (!path || text == null || !match) return false;
    let file = pending.get(path);
    if (!file) {
      const trailing = linuxPath ? /\/+$/ : /[\\/]+$/;
      const separator = linuxPath ? "/" : /[\\/]/;
      const relative = path.slice(root.folder.replace(trailing, "").length + 1);
      file = { path, relative, name: path.split(separator).at(-1), matches: [] };
      pending.set(path, file);
    }
    file.matches.push({
      line: data.line_number,
      text,
      start: characterOffset(text, match.start),
      end: characterOffset(text, match.end),
    });
    return false;
  }
  function files() {
    return [...confirmed.values()].sort((left, right) => left.relative.localeCompare(right.relative));
  }
  return {
    accept,
    files,
    async finish(verify, { code, stderr }) {
      if (code === 1) return { files: [], partial: false };
      if (code !== 0) throw new Error(stderr?.trim() || "ripgrep could not complete the search.");
      if (!complete && pending.size) {
        // A cut stream can omit the end record that would flag a later NUL.
        const scan = await verify([
          "--no-config", "--no-mmap", "--text", "--files-without-match", "--null",
          "--regexp", "\\x00", "--", ...pending.keys(),
        ]);
        if (scan.code !== 0 && scan.code !== 1) {
          throw new Error(scan.stderr.trim() || "Could not verify the remaining ripgrep results.");
        }
        if (scan.code === 0) {
          for (const path of scan.stdout.split("\0")) {
            if (pending.has(path)) confirmed.set(path, pending.get(path));
          }
        }
      }
      return { files: files(), partial: !complete };
    },
  };
}

export async function searchContents(exec, root, query, includeHidden) {
  if (insideGitMetadata(root.folder, !root.machine && !root.folder.startsWith("/"))) return { files: [], partial: false };
  const result = completedSearchStatus(await runSearch(exec, root, searchArguments(root, query, includeHidden)));
  const results = createContentResults(root);
  if (result.code === 0) {
    const records = result.stdout.split("\n");
    // Herdr can cut stdout mid-record without exposing the truncation flag.
    records.pop();
    for (const record of records.slice(0, MAX_RESULT_RECORDS)) results.accept(record);
  }
  return results.finish(args => runSearch(exec, root, args), result);
}
