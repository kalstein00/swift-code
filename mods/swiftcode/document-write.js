import { createHash } from "crypto";
import { exec, writeTextFile } from "herdr";
import { base64Encode, utf8Encode } from "./bytes.js";

const remoteStage = `
resolved=$(realpath -e -- "$1" && printf '.') || exit 1
target=\${resolved%?}
target=\${target%?}
[ -f "$target" ] && [ -w "$target" ] || exit 1
parent=\${target%/*}
temporary=$(mktemp -- "\${parent:-/}/.swiftcode-save-XXXXXXXXXX" && printf '.') || exit 1
temporary=\${temporary%?}
temporary=\${temporary%?}
printf '%s\\0%s\\0%s' "$target" "$temporary" "\${parent:-/}"
`;

const remoteCommit = `
staged=$(sha256sum <"$2") || exit 1
[ "\${staged%% *}" = "$4" ] || exit 1
exec 9<"$5" || exit 1
flock -x -w 5 9 || exit 1
chmod --reference="$1" -- "$2" || exit 1
actual=$(sha256sum <"$1") || exit 1
[ "\${actual%% *}" = "$3" ] || exit 3
mv -T -- "$2" "$1"
`;

export class ChangedOnDisk extends Error {}

export async function saveDocument(machine, path, expected, value) {
  if (!machine) {
    await writeTextFile(path, value, expected);
    return;
  }
  const command = (script, ...args) => exec("sh", ["-c", script, "sh", ...args], { on: machine });
  const stage = await command(remoteStage, path);
  if (stage.code !== 0) throw new Error("Could not prepare the remote file");
  const [target, temporary, parent] = stage.stdout.split("\0");
  if (!target || !temporary || !parent) throw new Error("Incomplete remote save preparation");
  try {
    const encoded = base64Encode(utf8Encode(value));
    for (let offset = 0; offset < encoded.length; offset += 16384) {
      const chunk = encoded.slice(offset, offset + 16384);
      const result = await command('printf "%s" "$2" | base64 -d >>"$1"', temporary, chunk);
      if (result.code !== 0) throw new Error("Could not stage the remote edit");
    }
    const digest = createHash("sha256").update(expected).digest("hex");
    const stagedDigest = createHash("sha256").update(value).digest("hex");
    const committed = await command(remoteCommit, target, temporary, digest, stagedDigest, parent);
    if (committed.code === 3) throw new ChangedOnDisk();
    if (committed.code !== 0) throw new Error("Could not replace the remote file");
  } finally {
    await command('rm -f -- "$1"', temporary).catch(() => {});
  }
}
