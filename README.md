# SwiftCode

SwiftCode is a native editor workspace mod for Herdr App.

## Install or update

Install [Herdr App](https://herdr.dev/download/) 0.1.20 or later on your Windows or Linux desktop. Download `SwiftCode.zip` from the [latest release](https://github.com/kalstein00/swift-code/releases/latest). Close Herdr App before installing or updating.

Extract the ZIP into the Herdr App home. The archive already contains a `mods/` directory with both `swiftcode` and `swiftcode-launcher`. You can also copy just those two directories into the profile's existing `mods/` directory. Install on the desktop client when editing SSH workspaces.

**Windows (PowerShell)** — run this from the download directory:

```powershell
$appHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME 'herdr-app' } else { Join-Path $HOME '.config/herdr-app' }
Expand-Archive -LiteralPath .\SwiftCode.zip -DestinationPath $appHome -Force
```

**Linux** — run this from the download directory:

```sh
app_home=${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}
mkdir -p "$app_home"
unzip -o SwiftCode.zip -d "$app_home"
```

If you start Herdr with a different profile, use that profile's directory as the destination. To verify the download, compare the ZIP's SHA-256 with the release notes using `Get-FileHash .\SwiftCode.zip` on Windows or `sha256sum SwiftCode.zip` on Linux.

## Open a workspace

In a Herdr space, open the command palette and choose **Open SwiftCode**. Repeating the command returns to that space’s existing SwiftCode tab. The Activity Bar opens File Explorer, Search, Source Control, and Settings. The Outline sits to the right of the editor area.

SwiftCode starts at the space’s initial folder on its machine. To change the workspace root, enter an absolute folder path on that machine and select **Open folder**. Other spaces keep their own roots. Shell commands such as `cd` affect the terminal tab’s current directory.

## Verify tab reuse

In an isolated Herdr session with two spaces and the mod installed, run `tests/workspace-tabs.ps1` with their IDs as `-FirstSpace` and `-SecondSpace`. The test opens SwiftCode in both spaces and verifies that reopening the first selects the same tab.

## Open and edit files

File Explorer lists folders before files and sorts numbered names naturally. Click a row to focus the tree. Use Up and Down to move, Home and End to jump to the first and last rows, Right to expand, Left to collapse or select the parent, and Enter to open a file or expand a folder. Expanded folders refresh automatically on the workspace's machine.

SwiftCode reuses the MIT-licensed SwiftTree folder and row models and its natural filename ordering from [SwiftTree](https://github.com/kalstein00/herdr-swift-tree/tree/c92b25d318516fc81d6e18bf2cf691e82ba07677).

In the SwiftCode tab, press **Ctrl+P** to find a file under the workspace root. The picker shows recent files from this workspace until you type a query. Result paths distinguish files with the same name. Use the arrow keys and Enter to open a preview, or Escape to return to the control you were using.

Press **Ctrl+Shift+F** to search workspace contents with ripgrep on the workspace's machine. Select a result to open the file at the matching line. Search uses the selected workspace root, even after a directory change in a terminal tab.

Select a file in File Explorer to preview it in the native editor. Select another file to reuse the preview tab. Double-click a file or edit its text to keep the tab. An asterisk marks pending changes. Use the editor tab strip to return to a file with its edits intact, including after switching to a Herdr terminal tab.

Use **Split right** or **Split down** to arrange two editor groups. Click a group before opening files so its tabs and the Outline follow that group. Both views of the same file share unsaved text. Each keeps its own primary selection range. Herdr 0.1.20 can scroll a reference view back to its caret during synchronization if the caret is offscreen. The native selection API restores a backward selection with its caret at the end.

Press **Ctrl+S** to save the active file on its owning machine. When closing a tab with pending edits, choose **Save** to write and close it, **Discard** to close it with its last saved contents intact, or **Cancel** to keep editing.

Saving replaces the file atomically and requires write access to the file's parent directory. If the write fails, the tab keeps your pending edits.

After an SSH interruption, press **Ctrl+S** when the connection returns. If the remote file changed, the editor shows your pending text beside the remote version. The remote copy stays on disk while you compare the two.

SwiftCode uses Herdr's built-in language grammars and active theme for syntax highlighting. In **Settings**, change font size, word wrap, indentation width, or whether Tab inserts spaces or a tab character. Changes apply to open editor tabs and are shared across SwiftCode workspaces in the app.

Changing the Herdr theme keeps the file's text and selection. In Herdr 0.1.20, refreshing syntax colors starts a fresh undo history and returns the editor viewport to the selection.

The **Outline** shows headings in Markdown and functions and methods in C, C++, JavaScript, and Python. It follows the active editor's pending text. Select an entry to move the caret to its declaration or heading. Names include enclosing classes or namespaces when available, and C/C++ entries include parameter lists.

Markdown heading discovery uses [CommonMark.js 0.31.2](https://github.com/commonmark/commonmark.js/tree/0.31.2). The bundled copy includes an ES module adapter and a source-position correction for headings after link definitions.

Source symbol discovery reuses [SwiftTree's Outline logic](https://github.com/kalstein00/herdr-swift-tree/blob/c92b25d318516fc81d6e18bf2cf691e82ba07677/mods/swifttree/preview-web/function-outline.js) and its pinned Lezer parsers. Herdr provides the native editing surface and syntax highlighting.

The native editor journey uses `Alpha.txt`, `Beta.txt`, and `Gamma.txt` with distinct contents on each test target. Capture the two consecutive previews, the strip after keeping Alpha and Beta and previewing Gamma, and each pending buffer after a terminal round trip. Use `tests/assert-editor-journey.py <captures> <windows|linux> <local|ssh>` with Python 3 and Tesseract to check those frames. Run `--help` for options.

## Review and commit Git changes

Open **Source Control** to review changes under the selected workspace folder. Select a file under **Changes** or **Staged** to inspect its working-tree or staged diff. **Stage** and **Unstage** update the repository's Git index. Enter a commit message after reviewing the staged files and select **Commit**. Use **Refresh** to pick up changes made in another terminal or client.

SwiftCode commits the reviewed index on the current branch. If the staged selection changes or contains files outside the workspace, the commit stops. Use the terminal for merge commits, detached HEAD, or workflows that require Git's commit hooks.

## Review and submit Perforce changes

Install the `p4` CLI and configure and authenticate a Perforce client on the workspace's machine. In **Source Control**, select **Perforce** and choose an existing numbered pending changelist. Under **Workspace files**, **Edit** opens a tracked file for editing, **Add** opens a new file, and **Delete** removes the local file and opens it for deletion.

Select an opened file to inspect its diff, then select **Submit** for the chosen changelist. SwiftCode checks the numbered changelist for changes and files outside the selected folder before sending the reviewed file list to Perforce. Keep the changelist's membership stable while submitting. Use the terminal for stream specs and to create numbered changelists.
