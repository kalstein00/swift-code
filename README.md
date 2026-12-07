# SwiftCode

SwiftCode is a native editor workspace mod for Herdr App.

## Open a workspace

Copy the `swiftcode` and `swiftcode-launcher` folders from `mods/` into the Herdr App home’s `mods/` directory. SwiftCode requires Herdr App 0.1.20 or later.

In a Herdr space, open the command palette and choose **Open SwiftCode**. Repeating the command returns to that space’s existing SwiftCode tab. The Activity Bar opens File Explorer, Search, Source Control, and Settings. The Outline sits to the right of the editor area.

SwiftCode starts at the space’s initial folder on its machine. To change the workspace root, enter an absolute folder path on that machine and select **Open folder**. Other spaces keep their own roots. Shell commands such as `cd` affect the terminal tab’s current directory.

## Verify tab reuse

In an isolated Herdr session with two spaces and the mod installed, run `tests/workspace-tabs.ps1` with their IDs as `-FirstSpace` and `-SecondSpace`. The test opens SwiftCode in both spaces and verifies that reopening the first selects the same tab.
