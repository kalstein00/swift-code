import { exec } from "herdr";

export function isWindowsPath(path) {
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(path);
}

const listWindowsFolder = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$directory = Get-Item -Force -LiteralPath (Get-Location).Path
$visited = @{}
while ($directory.LinkType) {
    if ($visited.ContainsKey($directory.FullName)) { throw 'Directory link cycle' }
    $visited[$directory.FullName] = $true
    $target = [string]($directory.Target | Select-Object -First 1)
    if (!$target) { throw 'Unresolved directory link' }
    if (![IO.Path]::IsPathRooted($target)) { $target = Join-Path $directory.Parent.FullName $target }
    $directory = Get-Item -Force -LiteralPath $target
}
$children = @(Get-ChildItem -Force -LiteralPath $directory.FullName | Select-Object Name,PSIsContainer,LinkType)
ConvertTo-Json -InputObject @($directory.FullName, $children) -Compress
`;

// Natural filename ordering adapted from SwiftTree's Linux directory reader.
function compareNames(left, right) {
  const leftParts = left.match(/\d+|\D+/g);
  const rightParts = right.match(/\d+|\D+/g);
  for (let index = 0; index < Math.min(leftParts.length, rightParts.length); index++) {
    const a = leftParts[index];
    const b = rightParts[index];
    if (/^\d/.test(a) && /^\d/.test(b)) {
      const first = a.replace(/^0+(?=\d)/, "");
      const second = b.replace(/^0+(?=\d)/, "");
      const order = first.length - second.length || first.localeCompare(second);
      if (order) return order;
    } else {
      const order = a.localeCompare(b);
      if (order) return order;
    }
  }
  return leftParts.length - rightParts.length || left.length - right.length || left.localeCompare(right);
}

export async function listFolder(root, machine) {
  const windows = !machine && isWindowsPath(root);
  const result = await exec(
    windows ? "powershell.exe" : "sh",
    windows
      ? ["-NoProfile", "-Command", listWindowsFolder]
      : ["-c", "pwd -P && printf '\\0' && find -P . -mindepth 1 -maxdepth 1 -printf '%y%Y%f\\0' && printf '\\0'"],
    { cwd: root || undefined, on: machine, timeout: 5000 },
  );
  if (result.code !== 0) throw new Error(result.stderr);
  let path;
  let entries;
  if (windows) {
    const [directory, children] = JSON.parse(result.stdout);
    path = directory;
    entries = children.map(({ Name, PSIsContainer, LinkType }) => ({
      name: Name, directory: PSIsContainer, link: Boolean(LinkType),
    }));
  } else {
    if (!result.stdout.endsWith("\0\0")) throw new Error("Incomplete directory listing");
    const [directory, ...children] = result.stdout.slice(0, -1).split("\0");
    path = directory.replace(/\n$/, "");
    entries = children.filter((entry) => entry[0] === "l" || entry[1] === "d" || entry[1] === "f")
      .map((entry) => ({
        name: entry.slice(2), directory: entry[1] === "d", link: entry[0] === "l",
        targetUnknown: entry[0] === "l" && !["d", "f"].includes(entry[1]),
      }));
  }
  entries = entries.filter(({ name }) => !/^\.swiftcode-save-[A-Za-z0-9]{10}$/.test(name));
  entries.sort((a, b) => Number(b.directory) - Number(a.directory)
    || (windows ? compareNames(a.name.toLowerCase(), b.name.toLowerCase()) : 0)
    || compareNames(a.name, b.name));
  return { path, entries };
}
