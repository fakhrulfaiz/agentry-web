/** True while a key press belongs to a field, menu or dialog, not to moving around the office. */
export function isTypingTarget(target: EventTarget | null): boolean {
  // A card drawer or dialog is open: the keys are its own, wherever the focus is.
  if (document.querySelector('dialog[open]') !== null) return true
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.closest('input, textarea, select, [role="menu"], [role="listbox"], [role="dialog"]') !== null
}

/** True for a click that ends a camera drag (the scene reports those as clicks too). */
export const isDragEnd = (e: { delta: number }): boolean => e.delta > 4
