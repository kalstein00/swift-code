import { exec } from "herdr";
import { parseGitStatus, stagedFingerprint, treeFingerprint } from "./git-status.js";

function filePaths(entry) {
  return entry.oldPath && entry.status !== "C" ? [entry.oldPath, entry.path] : [entry.path];
}

export class GitSource {
  constructor(scope) {
    this.scope = scope;
    this.root = null;
  }

  run(args, cwd = this.root) {
    return exec("git", ["--no-pager", "--literal-pathspecs", ...args], { on: this.scope.machine, cwd });
  }

  async checked(args, cwd, accepted = [0]) {
    const result = await this.run(args, cwd);
    if (!accepted.includes(result.code)) throw new Error(result.stderr.trim() || "Git command failed");
    return result.stdout;
  }

  async connect() {
    const output = await this.checked(["rev-parse", "--show-toplevel"], this.scope.folder);
    this.root = output.replace(/\r?\n$/, "");
  }

  async status() {
    if (!this.root) await this.connect();
    return parseGitStatus(await this.checked(
      ["status", "--porcelain=v2", "-z", "--untracked-files=all", "--", "."], this.scope.folder,
    ));
  }

  async diff(entry, staged) {
    const options = ["diff", "--no-ext-diff", "--no-textconv", "--no-color"];
    if (entry.untracked) {
      return this.checked([...options, "--no-index", "--", "/dev/null", entry.path], undefined, [0, 1]);
    }
    return this.checked([...options, ...(staged ? ["--cached"] : []), "--", ...filePaths(entry)]);
  }

  async stage(entry) {
    const paths = entry.staged ? [entry.path] : filePaths(entry);
    await this.checked(["update-index", "--add", "--remove", "--", ...paths]);
  }

  async unstage(entry) {
    const head = await this.run(["rev-parse", "--verify", "--quiet", "HEAD"]);
    if (head.code !== 0 && head.code !== 1) throw new Error(head.stderr.trim() || "Could not read Git HEAD");
    const command = head.code === 0 ? ["restore", "--staged"] : ["rm", "-f", "--cached"];
    await this.checked([...command, "--", ...filePaths(entry)]);
  }

  async commit(message, entries) {
    const branch = await this.run(["symbolic-ref", "--quiet", "HEAD"]);
    if (branch.code !== 0) throw new Error("Check out a Git branch before committing from SwiftCode");
    const ref = branch.stdout.trim();
    const operations = await Promise.all(["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD"]
      .map((name) => this.run(["rev-parse", "--verify", "--quiet", name])));
    if (operations.some(({ code }) => code === 0)) {
      throw new Error("Finish the in-progress Git operation before committing from SwiftCode");
    }
    const base = (await this.checked(["rev-parse", "--verify", "--quiet", ref], undefined, [0, 1])).trim();
    const tree = (await this.checked(["write-tree"])).trim();
    const previous = base || (await this.checked(["hash-object", "-w", "-t", "tree", "--stdin"])).trim();
    const changes = await this.checked(["diff-tree", "-r", "--raw", "--no-abbrev", "--no-renames",
      "--no-commit-id", "-z", previous, tree]);
    if (treeFingerprint(changes) !== stagedFingerprint(entries)) {
      throw new Error("The Git index changed or has staged files outside this workspace. Review the staged selection.");
    }
    const sign = (await this.checked(["config", "--bool", "--get", "commit.gpgsign"], undefined, [0, 1])).trim();
    const commit = (await this.checked([
      "commit-tree", tree, ...(base ? ["-p", base] : []), ...(sign === "true" ? ["-S"] : []), "-m", message,
    ])).trim();
    await this.checked(["update-ref", "-m", `commit: ${message.split("\n")[0]}`, ref, commit, base || "0".repeat(tree.length)]);
    return `Committed ${commit.slice(0, 10)}`;
  }
}
