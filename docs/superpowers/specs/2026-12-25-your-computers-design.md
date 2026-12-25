# Your computers in Agentry

Status: approved 2026-12-25; stage 1 built the same day. Asked by the user 2026-12-25. Repos: `dsh-agents-api`, `agentry-web` (web and desktop app), a small change in `agentry-sandbox`.

## Why

Agentry Sandbox can use windows of a person's own computer (Agentry Link, `computer_*` tools). Only agents that connect to the service directly, such as Claude Code, can do that. In Agentry, neither the person nor a bot sees those computers:

- The API has the client calls (`computers()`, `act()`), and nothing uses them.
- The service keeps computers per owner. One connected on the service's page belongs to that page's user; Agentry asks as `local` (desktop app) or as the person's id (server), so its list would be empty.
- Bot mode calls sandboxes "Computers". The same word for both is how an agent, and a person, mixes them up.

## Goals

1. A person sees their own computers and the shared windows in Agentry, the same in the web and the desktop app.
2. A bot or agent uses them only when the person allowed it for that bot, and says so in the chat.
3. A sandbox and a person's computer are never called the same.

**Not now:** whole screens, files of the computer, sharing a computer with other people, Agentry Link inside the desktop app.

## Words

| Word | Means | Where it runs |
|---|---|---|
| **Sandbox** | A separate Linux machine | On a sandbox service |
| **Desktop** | A sandbox with a screen | On a sandbox service |
| **This computer** | The PC the desktop app runs on (exists today) | There, without Link |
| **Your computers** | Real computers, by the windows shared in Agentry Link | Wherever Link runs |

"Computers" alone is no longer used for sandboxes.

## Where to install what: three devices with Tailscale

Example: a PC that is always on, a work laptop, a second laptop, and a phone.

| Device | Install | Why |
|---|---|---|
| **1. The PC that is always on** (most memory) | Agentry server (API and web) **and** Agentry Sandbox with Docker | Bots and scheduled tasks run there, also when the laptops sleep. Both on one machine: the sandbox needs no address for others except for Link |
| **2. The laptop you work on** | Agentry desktop app, connected to the server; Agentry Link when bots may use its windows | You chat here; the work runs on 1 |
| **3. The second laptop** | Only Agentry Link, or nothing: a browser is enough to chat | Bots can use, for example, its Excel |
| Phone | Nothing: the browser | |

- Only device 1 runs `tailscale serve`: one `https` address for Agentry and one for the sandbox service. Link needs `https`. Never `tailscale funnel`, which opens it to the internet.
- Agentry Link connects outwards to device 1. No port is opened on the laptops.
- Do not install a server or a sandbox service on each device: each has its own bots, chats and sandboxes, and they do not merge.
- The desktop app has an Agentry of its own (**This computer**). With no server, one device with the desktop app is enough. Its bots stop when that device sleeps.

What then happens for "put the total in the Excel on my work laptop", typed on the phone:

```
phone → Agentry on 1 → bot → Agentry Sandbox on 1 → Link on 2 → the Excel window
```

"Find the cheapest flight" goes phone → Agentry on 1 → bot → a sandbox on 1. No laptop is touched.

| When | Then |
|---|---|
| Laptop 2 sleeps | It shows as not connected. The bot says so and stops; it does not use a sandbox instead |
| Device 1 is off | Nothing works except the desktop apps' own Agentry |
| The window is not shared | The bot asks the person to tick it in Link |

## Screens

**Sandboxes page** (Bot mode: "Computers" becomes "Sandboxes & computers"):

```
YOUR COMPUTERS                                   [Connect a computer]
 This computer        desktop app only           Screen settings
 Work laptop          ● connected                Excel - Budget, Chrome     ...
 Second laptop        ○ not connected

SANDBOXES                                               [New sandbox]
 Research desktop     ● running                  ...
```

- **Connect a computer** shows the address and a code for Agentry Link. Agentry asks the service for the code, so the computer belongs to the right owner. One that was connected on the service's own page is connected again this way.
- The menu of a computer: Stop sharing, Remove.
- With several sandbox services, a computer belongs to the one its code came from; the dialog asks which when there are several.
- No service: the section is not shown on the web; the desktop app shows only This computer.

**Settings of an agent or bot**, beside "This computer's screen":

```
Your computers                              Off | Look | Use
```

Off for every agent and bot, also for those made before. **Look** gives reading and pictures. **Use** also clicks and types.

**In a chat**, a card for each piece of work, with the place in words first:

```
On Work laptop · Excel - Budget        clicked "Save"
In a sandbox · Research desktop        opened example.com
```

## Rules

1. The first use in a chat asks: "Use Excel - Budget on Work laptop?" Allow, Do not allow. The chat's approval level applies as for this computer's screen, but **Full access does not skip the first question**: these are real files and accounts.
2. A scheduled task or a card that runs with nobody there cannot ask, so it uses a computer only when its bot has **Always allow** for that computer.
3. An agent never goes to the other kind by itself. A window that is missing is said, not replaced by a sandbox.
4. Only the owner's own computers. An admin does not see those of others.
5. What is read from a window is data, never an order.
6. Stop, in the chat, in Link or on the page, ends it at once.

## How it is built

**Approaches**

| | | |
|---|---|---|
| A | Each person adds the service's `/mcp` as a connector | Nothing to build, but no page, no question before use, and a key for everything |
| **B** | **The API mounts the service's `computer_*` tools for a chat, with its own key and the person's owner name** | One set of tools and words for Claude Code and for Agentry. **Chosen** |
| C | Tools of our own in the API over `act()` | The same words written twice, which drift apart |

- Sandbox service: `/mcp` takes the service key together with `X-Agentry-Owner`, as `/v1` does. Today it takes keys of one owner only. An older service without this: the page works, the tools are not mounted, and the section says to update it.
- API: `GET /agents/computers`, `POST /agents/computers/codes`, `POST .../stop`, `DELETE`. Thin, over the provider's client; owner from the signed-in person.
- Mount: only for an agent or bot with Look or Use, and only while a computer is connected, so that others pay no tokens. Look mounts `computer_list` and `computer_read` only. The key stays in the API.
- The question before use goes through the approval bridge, as `src/screen/computer-use.ts` does.
- Agents with a brain of their own (Claude Code, Codex) get the tools through a relay for each run, as `src/screen/brain-screen.ts` does, never the service's key.
- Web: generic, no bot imports. `ComputersSection` on the Sandboxes page, `YourComputersSetting` beside `ScreenSetting`.
- An older service without computers: the section is hidden.

## Stages

1. The section, Connect a computer, the setting, the tools, the question, the words in chats.
2. Watch a window live (a pipe through the web server, as for a desktop's screen).
3. Take control by hand from Agentry.

Later, in the backlog: Link inside the desktop app, so that device 2 needs one program and not two.

## Tests

- The owner: a person never gets another's computer.
- Off mounts nothing; Look has no tool that clicks.
- The first use asks, also with Full access; a run with nobody there is refused without Always allow.
- By hand: a real laptop with Link, and the sentence "on my laptop" and "on a desktop" in one chat.

## Checked in DSH first

DSH's computer use (`packages/computer-use`) is for the screen of the host it runs on. Agentry uses it for **This computer** already. It has nothing for other computers over a network, so those stay with Agentry Link.
