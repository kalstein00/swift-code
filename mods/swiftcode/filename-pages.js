import { exec } from "herdr";
import { base64Decode, base64Encode, utf8Decode, utf8Encode } from "./bytes.js";

const pageBytes = 131072;

const spoolLinux = `
file=$(mktemp "\${TMPDIR:-/tmp}/.swiftcode-filename-XXXXXXXXXX") || exit 1
rg "$@" >"$file"
code=$?
if [ "$code" -gt 1 ] && [ ! -s "$file" ]; then rm -- "$file"; exit "$code"; fi
printf '%s\\0%s' "$file" "$(wc -c <"$file")"
`;

function spoolWindows(args) {
  const commandLine = args.join(" ");
  return `
$ErrorActionPreference = 'Stop'
$file = Join-Path ([IO.Path]::GetTempPath()) ('.swiftcode-filename-' + [Guid]::NewGuid().ToString('N'))
try {
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = 'rg.exe'
    $start.Arguments = '${commandLine}'
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $process = [Diagnostics.Process]::Start($start)
    $stream = [IO.File]::Open($file, [IO.FileMode]::CreateNew)
    try { $process.StandardOutput.BaseStream.CopyTo($stream) }
    finally { $stream.Dispose() }
    $process.WaitForExit()
    if ($process.ExitCode -gt 1 -and (Get-Item -LiteralPath $file).Length -eq 0) { throw 'Filename search failed' }
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    [Console]::Write($file + [char]0 + (Get-Item -LiteralPath $file).Length)
} catch {
    Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
    throw
}
`;
}

// Keep ripgrep's search scope on projects whose listing exceeds the host
// reply limit. Read bounded binary pages and decode whole NUL-terminated paths.
export async function pagedFilenameRecords(scope, windows, args, current) {
  const options = { cwd: scope.folder, on: scope.machine };
  const shell = (command, parameters = []) => windows
    ? exec("powershell.exe", ["-NoProfile", "-Command", command], options)
    : exec("sh", ["-c", command, "sh", ...parameters], options);
  const spool = await shell(windows ? spoolWindows(args) : spoolLinux, args);
  if (spool.code !== 0 || !spool.stdout) throw new Error("Could not index filenames");
  const [path, length] = spool.stdout.split("\0");
  const size = Number(length);
  const encoded = base64Encode(utf8Encode(path));
  const decode = `$file = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))`;
  const records = [];
  let tail = new Uint8Array(0);
  try {
    if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid filename index size");
    for (let page = 0; page * pageBytes < size && current(); page++) {
      const output = await shell(windows ? `
${decode}
$stream = [IO.File]::OpenRead($file)
try {
    $stream.Position = ${page * pageBytes}
    $buffer = New-Object byte[] ${pageBytes}
    $length = $stream.Read($buffer, 0, $buffer.Length)
    [Console]::Write([Convert]::ToBase64String($buffer, 0, $length))
} finally { $stream.Dispose() }
` : 'dd if="$1" bs="$2" skip="$3" count=1 status=none | base64 -w0', [path, String(pageBytes), String(page)]);
      if (output.code !== 0) throw new Error("Could not read filename page");
      const bytes = base64Decode(output.stdout);
      if (bytes.length !== Math.min(pageBytes, size - page * pageBytes)) {
        throw new Error("Incomplete filename page");
      }
      const data = new Uint8Array(tail.length + bytes.length);
      data.set(tail);
      data.set(bytes, tail.length);
      let from = 0;
      for (let end = data.indexOf(0); end >= 0; end = data.indexOf(0, from)) {
        try {
          records.push(utf8Decode(data.subarray(from, end)));
        } catch (error) {
          if (!(error instanceof URIError)) throw error;
        }
        from = end + 1;
      }
      tail = data.subarray(from);
    }
    if (!current()) return [];
    if (tail.length) throw new Error("Incomplete filename page");
    return records;
  } finally {
    await shell(windows ? `${decode}; Remove-Item -LiteralPath $file` : 'rm -- "$1"', [path]).catch(() => {});
  }
}
