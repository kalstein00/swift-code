const pathColumns = { 1: 8, 2: 9, u: 10 };

function nulRecords(output, label) {
  const records = output.split("\0");
  if (records.pop() !== "") throw new Error(`${label} output was incomplete`);
  return records;
}

export function parseGitStatus(output) {
  const entries = [];
  const records = nulRecords(output, "Git status");
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    if (record.startsWith("? ")) {
      entries.push({ path: record.slice(2), staged: false, changed: true, untracked: true });
      continue;
    }
    const kind = record[0];
    const count = pathColumns[kind];
    if (!count) throw new Error("Could not read Git status");
    const fields = record.split(" ", count);
    const path = record.slice(fields.join(" ").length + 1);
    if (fields.length !== count || !path) throw new Error("Git status output was incomplete");
    const xy = fields[1];
    let oldPath = "";
    if (kind === "2") {
      oldPath = records[++i];
      if (!oldPath) throw new Error("Git rename output was incomplete");
    }
    entries.push({
      path, oldPath, staged: xy[0] !== ".", changed: xy[1] !== ".", unmerged: kind === "u",
      headMode: fields[3], indexMode: fields[4], head: fields[6], index: fields[7], status: xy[0],
    });
  }
  return entries;
}

export function stagedFingerprint(entries) {
  const changes = [];
  for (const entry of entries.filter((item) => item.staged)) {
    const { path, oldPath, headMode, indexMode, head, index, status } = entry;
    const noObject = "0".repeat(index.length);
    if (status === "R") changes.push([oldPath, headMode, "000000", head, noObject]);
    const added = status === "R" || status === "C";
    changes.push([path, added ? "000000" : headMode, indexMode, added ? noObject : head, index]);
  }
  return JSON.stringify(changes.sort());
}

export function treeFingerprint(output) {
  const records = nulRecords(output, "Git tree diff");
  const changes = [];
  for (let i = 0; i < records.length; i += 2) {
    const match = /^:(\d{6}) (\d{6}) (\S+) (\S+) [ADMT]$/.exec(records[i]);
    const path = records[i + 1];
    if (!match || !path) throw new Error("Could not read the Git tree diff");
    changes.push([path, ...match.slice(1)]);
  }
  return JSON.stringify(changes.sort());
}
