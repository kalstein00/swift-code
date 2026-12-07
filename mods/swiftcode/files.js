import { exec } from "herdr";

export function isWindowsPath(path) {
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(path);
}

export async function workspaceFiles(root, machine) {
  const windows = !machine && isWindowsPath(root);
  const result = await exec(
    windows ? "powershell.exe" : "sh",
    windows
      ? ["-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -InputObject @(Get-ChildItem -File -LiteralPath . | Select-Object Name,FullName) -Compress"]
      : ["-c", "pwd -P && printf '\\0' && find . -maxdepth 1 -type f -printf '%f\\0'"],
    { cwd: root || undefined, on: machine },
  );
  if (result.code !== 0) throw new Error(result.stderr);
  if (windows) {
    return JSON.parse(result.stdout)
      .map(({ Name, FullName }) => ({ name: Name, path: FullName }))
      .sort((left, right) => left.name.localeCompare(right.name));
  }
  const [directory, ...names] = result.stdout.split("\0");
  const base = directory.replace(/\n$/, "").replace(/\/+$/, "");
  return names.filter(Boolean).sort().map((name) => ({ name, path: `${base}/${name}` }));
}
