# Phone layout

Status: approved in chat 2026-12-26. Only below 768px; the computer view does not change.

## Why

On a phone the profile and a row of icons without names came after all chats, and moved away as more chats loaded. Two bars and a row of chips stood above a chat. The message box showed every control all the time.

## Checked in DSH first

DSH's web client has a drawer for its session list, but it is built on its own components and pages. The parts used here are astryx's (`AppShell` with its own `mobileNav`, `MobileNav`, `BottomSheet`, `DropdownMenu` as a sheet).

## What changes

1. **One top row:** menu, the title, ⋯. In ⋯: Trajectory, files and terminal, Open in canvas when there is one, where the chat runs. The lost-connection pill still shows by itself. While Trajectory is open the Chat | Trajectory pill is the way back.
2. **The menu, from the left:** Chats | Bots on top; New chat and the pages you work in, by name; More opens the others in a sheet; the chats scroll by themselves; profile and Settings stay at the bottom. Going to a page closes it, switching Chats and Bots does not.
3. **The message box:** one line (attach, text, microphone) until it is used. Open it has one button for the model and effort; its sheet has every choice of the chat with its name. It stays open while there is something in it and closes on a tap elsewhere. Stop shows while the agent works. The keyboard comes only when you tap.
4. **A new chat:** the box is at the bottom, the agent and where it runs show with the open box.
5. **Bot chats** have the same row, menu and box.
6. **The chat uses the width:** one margin at the side instead of three.

## Notes for later changes

- The menu is AppShell's `mobileNav.content`, mounted all the time. As `sideNav` it would sleep until it is opened, and its chats would load only then.
- Whether a tap was in the box is decided when the finger comes down: opening the box moves things, so the click that follows can land beside it.
