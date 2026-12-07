export function textEdit(before, after, caret) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = before.length;
  let newEnd = after.length;
  while (end > start && newEnd > start && before[end - 1] === after[newEnd - 1]) {
    end--;
    newEnd--;
  }
  const removed = end - start;
  const inserted = newEnd - start;
  const candidate = caret - inserted;
  if (candidate >= 0 && candidate < start
      && before.slice(candidate + removed) === after.slice(caret)) {
    start = candidate;
    end = candidate + removed;
    newEnd = caret;
  }
  const lowSurrogate = (code) => code >= 0xdc00 && code <= 0xdfff;
  if (lowSurrogate(before.charCodeAt(start)) || lowSurrogate(after.charCodeAt(start))) start--;
  if (lowSurrogate(before.charCodeAt(end)) || lowSurrogate(after.charCodeAt(newEnd))) {
    end++;
    newEnd++;
  }
  return { start, end, insert: after.slice(start, newEnd) };
}

export function shiftSelection(range, edit) {
  const move = (offset) => {
    if (offset <= edit.start) return offset;
    if (offset >= edit.end) return offset + edit.insert.length - (edit.end - edit.start);
    return edit.start + Math.min(offset - edit.start, edit.insert.length);
  };
  const followsInsertion = range.start !== range.end && range.start === edit.start && edit.start === edit.end;
  return { start: followsInsertion ? range.start + edit.insert.length : move(range.start), end: move(range.end) };
}

export function mirrorEdit(editor, before, after, caret) {
  const edit = textEdit(before, after, caret);
  const selection = shiftSelection(editor.selected_range(), edit);
  editor.set_selected_range({ start: edit.start, end: edit.end });
  editor.replace(edit.insert);
  editor.set_selected_range(selection);
}
