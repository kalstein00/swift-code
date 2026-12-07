# SwiftCode

SwiftCode is a Herdr App mod for working with code in local and SSH environments.

## Language

**SwiftCode tab**:
The Herdr tab that contains a space's SwiftCode workspace. Each space has one SwiftCode tab, and switching to a terminal tab preserves its open files and pending edits.

**Activity Bar**:
The strip at the far left of SwiftCode that gives access to File Explorer, Search, Source Control, and Settings.

**Workspace root**:
The local or SSH folder that defines the scope of File Explorer, Search, and Source Control in a space. It stays selected until the user chooses another folder, even when a terminal changes directory.

**Editor tab**:
A file open in the central editor. Users can switch between editor tabs and continue editing each file with its pending changes intact.

**Editor group**:
A region of the central editor with its own file tabs. Splitting left/right or top/bottom creates a second view where the same file can have a different cursor and scroll position while sharing its text edits.

**Preview tab**:
A reusable editor tab opened by selecting a file or a search result. Double-clicking the file or editing its contents keeps the tab open when another file is selected.

**Source Control**:
The view for working with changes managed by Git or Perforce.

**Editor settings**:
The SwiftCode preferences for font size, line wrapping, and indentation width and style. They apply to open editors, whose colors follow the active Herdr theme.

**Outline**:
The view in the right sidebar that lists navigable items in the focused editor's current text, including pending edits. Examples include a function or a document heading.
