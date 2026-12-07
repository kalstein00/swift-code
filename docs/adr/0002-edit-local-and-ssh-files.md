# Preserve pending edits across SSH interruptions

Local and SSH files use explicit save. If SSH disconnects, SwiftCode keeps the edited document available and checks the remote version on reconnect so the user can compare conflicting changes before saving. Closing an edited tab offers save, discard, and cancel.
