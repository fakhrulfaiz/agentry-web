# Canvas design reference (2026-12-15)

What other chat apps do beside the conversation, and what Agentry's canvas should take from it. "Read" means I read the code (LibreChat, MIT, cloned for reference, not copied). "From memory" means a well-known pattern I did not verify in a running app today.

## Patterns

| Pattern | Seen in | Agentry |
|---|---|---|
| Header: title, version control, actions, close | LibreChat (read), claude.ai (from memory) | Have it (title, version picker, Present, Download, Publish) |
| **Preview / Code** switch on the same artifact | LibreChat (read: tabs, plus refresh), claude.ai (from memory) | Add: Code tab with the HTML source, Copy |
| Version arrows (previous / next) with "n of m" | LibreChat (read), claude.ai (from memory) | Have a picker; arrows are quicker, add them |
| Refresh the preview (restart animations) | LibreChat (read) | Add; slides and animated pages need it |
| Copy and Download | LibreChat (read) | Download have; Copy add |
| Open in its own window / full screen | LibreChat undock (read) | Present is full screen; add Open in new tab for websites |
| **Device width** (desktop, tablet, phone) for web pages | v0, Lovable (from memory) | Add for `page` only: three width buttons |
| Select text, then **ask the agent about it** | ChatGPT canvas, claude.ai (from memory) | Later: selection in the canvas pre-fills the composer with the quote |
| Edit in place | ChatGPT canvas (from memory) | Have (click text, Save) |
| Publish / share with an address | claude.ai, v0, Lovable (from memory) | Make direct, with confirmation (see the publish plan) |
| Slide strip (thumbnails) beside a deck | PowerPoint, Gamma (from memory) | Later: slide list on the left of the canvas |

## What to avoid

- A canvas that opens for ordinary answers (only slides and pages open it).
- Hidden instructions: the style brief is visible in the first message.
- Asking for approval inside a chat turn when the person pressed a button: the button's own confirmation is the approval.

## Order of work

1. Preview / Code, Copy, refresh, version arrows, device widths (small, canvas only).
2. Direct Publish with confirmation.
3. Slide strip and "ask about this".
