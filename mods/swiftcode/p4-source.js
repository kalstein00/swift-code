import { createHash } from "crypto";
import { exec, readTextFile, writeTextFile } from "herdr";
import { isWindowsPath } from "./files.js";
import { base64Encode, utf8Encode } from "./bytes.js";
import { encodeP4Path, openedFingerprint, parseP4Records, relativeP4Path, reviewedP4Form } from "./p4-status.js";

const submitOnPosix = `
form=$1
digest=$2
shift 2
actual=$(sha256sum <"$form" | cut -d" " -f1)
[ "$actual" = "$digest" ] || exit 1
p4 "$@" <"$form"
`;
const submitOnWindows = [
  "$OutputEncoding = New-Object System.Text.UTF8Encoding($false)",
  "$data = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)))",
  "$commandArgs = @($data.args)",
  "Get-Content -Raw -Encoding UTF8 -LiteralPath $data.file | & p4 @commandArgs",
  "exit $LASTEXITCODE",
].join("; ");

function singleFileDiff(path, text, marker) {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const added = marker === "+";
  return [added ? "--- /dev/null" : `--- ${path}`, added ? `+++ ${path}` : "+++ /dev/null",
    added ? `@@ -0,0 +1,${lines.length} @@` : `@@ -1,${lines.length} +0,0 @@`,
    ...lines.map((line) => marker + line),
  ].join("\n");
}

export class P4Source {
  constructor(scope) {
    this.scope = scope;
    this.windows = !scope.machine && isWindowsPath(scope.folder);
    const path = this.windows ? scope.folder.replace(/\\/g, "/") : scope.folder;
    this.filespec = encodeP4Path(path.replace(/\/+$/, "")) + "/...";
  }

  args(args) {
    const globals = this.connection ? [
      ...(this.connection.port ? ["-p", this.connection.port] : []),
      "-c", this.connection.clientName, "-u", this.connection.userName,
    ] : [];
    return ["-d", this.scope.folder, ...globals, ...args];
  }

  run(args, timeout) {
    return exec("p4", this.args(args), { cwd: this.scope.folder, on: this.scope.machine, timeout });
  }

  async submitForm(form) {
    const args = this.args(["-ztag", "submit", "-i"]);
    const options = { cwd: this.scope.folder, on: this.scope.machine, timeout: 120000 };
    const encode = (text) => base64Encode(utf8Encode(text));
    const powershell = (script) => exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], options);
    const shell = (script, ...parameters) => exec("sh", ["-c", script, "swiftcode-p4", ...parameters], options);
    const prepared = this.windows ? await powershell("[IO.Path]::GetTempFileName()") : await shell("umask 077; mktemp");
    const file = prepared.stdout.replace(/\r?\n$/, "");
    if (prepared.code !== 0 || !file) throw new Error("Could not prepare the Perforce submit form");
    try {
      if (this.windows) {
        await writeTextFile(file, form, "");
        return await powershell(`$encoded = '${encode(JSON.stringify({ file, args }))}'; ${submitOnWindows}`);
      }
      if (!this.scope.machine) {
        await writeTextFile(file, form, "");
      } else {
        const encoded = encode(form);
        for (let offset = 0; offset < encoded.length; offset += 16384) {
          const result = await shell('printf "%s" "$2" | base64 -d >>"$1"', file, encoded.slice(offset, offset + 16384));
          if (result.code !== 0) throw new Error("Could not stage the Perforce submit form");
        }
      }
      const digest = createHash("sha256").update(form).digest("hex");
      return await shell(submitOnPosix, file, digest, ...args);
    } finally {
      const cleanup = this.windows
        ? powershell(`$file = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encode(file)}')); Remove-Item -LiteralPath $file -Force`)
        : shell('rm -f -- "$1"', file);
      await cleanup.catch(() => {});
    }
  }

  async records(args, { empty = false, timeout } = {}) {
    const result = await this.run(["-Mj", "-ztag", ...args], timeout);
    const records = parseP4Records(result.stdout);
    const errors = records.filter((record) => Number(record.severity) >= 3 &&
      !(empty && Number(record.generic) === 17));
    if (errors.length || (result.code !== 0 && !(empty && records.length &&
      records.every((record) => Number(record.generic) === 17)))) {
      throw new Error(errors.map(({ data }) => data.trim()).join("\n") || result.stderr.trim() || "Perforce command failed");
    }
    return records;
  }

  async connect() {
    const [info] = await this.records(["info"]);
    if (!info?.clientName || !info.clientRoot || !info.userName) {
      throw new Error("Configure a Perforce client for this workspace folder");
    }
    const settings = await this.run(["set", "-q", "P4PORT"]);
    const port = settings.stdout.match(/^P4PORT=(.+)$/m)?.[1].trim();
    this.connection = { clientName: info.clientName, userName: info.userName, port };
  }

  async status() {
    if (!this.connection) await this.connect();
    const { clientName, userName } = this.connection;
    const [changes, mapped, additions, opened] = await Promise.all([
      this.records(["changes", "-s", "pending", "-c", clientName, "-u", userName]),
      this.records(["fstat", "-T", "depotFile,clientFile,action,change,haveRev,headAction,headType", this.filespec], { empty: true }),
      this.records(["reconcile", "-n", "-a", "-f", this.filespec], { empty: true }),
      this.records(["opened", this.filespec], { empty: true }),
    ]);
    const byDepot = new Map(opened.filter(({ depotFile }) => depotFile).map((entry) => [entry.depotFile, entry]));
    const files = [...mapped.filter((entry) => entry.haveRev || entry.action),
      ...additions.filter(({ action }) => action === "add")]
      .flatMap((entry) => {
        if (!entry.clientFile) return [];
        const path = relativeP4Path(this.scope.folder, entry.clientFile, this.windows);
        if (!path) return [];
        const open = byDepot.get(entry.depotFile);
        return [{
          path, local: entry.clientFile, depotFile: entry.depotFile, haveRev: entry.haveRev,
          action: open?.action ?? entry.action, change: open?.change ?? entry.change,
          type: open?.type ?? entry.headType, untracked: !open && !entry.haveRev && entry.action === "add",
        }];
      });
    const pending = changes.filter(({ change }) => /^[1-9]\d*$/.test(change));
    return { files, pending };
  }

  async open(action, entry, change) {
    const file = action === "add" ? entry.local : entry.depotFile;
    await this.records([action, ...(action === "add" ? ["-f"] : []), "-c", change, file]);
  }

  async diff(entry) {
    const { action, depotFile, path, local, haveRev } = entry;
    const type = entry.type?.split("+")[0];
    if (type === "symlink") return "Symlink preview unavailable";
    if (type === "binary") return "Binary file";
    if (action === "add") {
      const text = await readTextFile(local, { on: this.scope.machine });
      return text === null ? "" : singleFileDiff(path, text, "+");
    }
    const result = await this.run(action === "delete"
      ? ["print", "-q", `${depotFile}#${haveRev ?? "have"}`]
      : ["diff", "-du", depotFile]);
    if (result.code !== 0) throw new Error(result.stderr.trim() || "Could not read the Perforce diff");
    return action === "delete" ? singleFileDiff(path, result.stdout, "-") : result.stdout;
  }

  async submit(change, expected) {
    const { clientName, userName } = this.connection;
    const [form] = await this.records(["change", "-o", change]);
    if (form?.Client !== clientName || form.User !== userName || form.Status !== "pending" || form.Stream) {
      throw new Error("Choose a pending file changelist owned by this Perforce client");
    }
    const streams = await this.records(["opened", "-So", "-c", change], { empty: true });
    if (streams.some(({ stream, Stream }) => stream || Stream)) {
      throw new Error("Use the terminal to submit an open Perforce stream spec");
    }
    const actual = await this.records(["opened", "-c", change], { empty: true });
    if (openedFingerprint(actual) !== openedFingerprint(expected)) {
      throw new Error("The changelist changed or has files outside this workspace. Review it again.");
    }
    const raw = await this.run(["change", "-o", change]);
    if (raw.code !== 0) throw new Error(raw.stderr.trim() || "Could not read the Perforce change form");
    const result = await this.submitForm(reviewedP4Form(raw.stdout, expected));
    if (result.code !== 0) throw new Error(result.stderr.trim() || result.stdout.trim() || "Perforce submit failed");
    const submitted = result.stdout.match(/^\.\.\. submittedChange ([1-9]\d*)\r?$/m)?.[1];
    if (!submitted) throw new Error("Perforce did not confirm a submitted changelist");
    return submitted;
  }
}
