# Voice: talk to Agentry, and let it work faster while you do

Status: approved 2026-12-25; stage 1 built the same day (what was tried and what is left: `docs/backlog.md`, Voice). English only for now (user, 2026-12-25). Three stages; each is useful alone and is released before the next begins.

## Why

A person with their hands full, or on a phone, wants to say what they need and hear the answer. OpenAI's Skydive (14 December 2026) and its open copy Freefall (MIT) made people expect that an agent also works on the screen while they talk. Agentry can already use windows of a real PC and desktops of sandboxes, from any browser. It cannot hear or speak, and its work on a screen is slow.

**Good when:** from the phone, by voice, "put the total in the Excel on my work PC" is done, and Agentry says so aloud.

**Not good when:** a recording goes to a paid cloud without the person knowing; a wrongly heard sentence sends, deletes or buys something; a microphone stays on unseen.

## Rules for every stage

1. The microphone is on only after a click, and the page always shows it.
2. Recordings are never stored. They are not in chats, logs or activity.
3. Speech becomes text on the person's own Agentry by default. A cloud is a choice, with its name shown.
4. Voice gives no new rights. Every approval, "Always allow" and share works as for typed text.
5. An approval is never given by voice. A misheard "yes" must not send an email.
6. Everything works in the web app and the desktop app. Where something cannot work, its button is not shown.

## Checked in DSH first

Found in `dsh-v0.3.0-rc.4`, `packages/experimental`:

| DSH has | Use |
|---|---|
| `speech-to-text` (`ctx.speechToText`), providers `sensevoice` (local) and `deepseek` (cloud) | Yes, as they are |
| `api-speech-to-text`, `client-ui-voice-input` (DSH's own web page) | No: they need DSH's web client. The recording code (`audio.ts`, 188 lines, MIT) is copied with a notice |
| `text-to-speech`, `read-aloud` | Not at first: the only provider is DeepSeek's paid cloud, and `read-aloud` finds messages in DSH sessions, not in bot chats |
| `computer-use` (screen of This computer) | Already used. No stop with Esc found in its docs |

Facts about the local model (SenseVoice): 239 MB download, processor only, Chinese, Cantonese, English, Japanese and Korean, whole recordings up to 120 seconds, no live captions. Its program (`sherpa-onnx`, Apache-2.0) is 32 MB on Linux. The desktop build removes it today.

## Stage 1: speak and listen in a chat

### What the person sees

- **Microphone** in the message box, beside Send. Click: a bar with the sound level, the time, Cancel and Done. Done puts the words into the message box at the cursor. The person reads, corrects and sends. It never sends by itself.
- **First use:** "Download the speech model (239 MB)", with progress. On a server only an admin can do it; others see "Ask your admin to set up voice".
- **Read aloud:** a speaker icon under each finished reply, beside Copy; again stops it. Code, tables and links are left out.
- **Settings, General, Voice:** where speech becomes text (This Agentry, or DeepSeek cloud: "paid, sends your recording to DeepSeek"), the voice for reading, and its speed.

In every chat: agents, bots, Ask Agentry and the new-chat page. All use the same `Composer`.

### Approaches

1. **DSH's speech service behind our API** (chosen). Private, free, one behaviour in every browser. Costs a download and some processor time.
2. The browser's own speech recognition. No work, but Chrome and Safari may send the sound to Google or Apple, and it does not work in our desktop app.
3. A cloud model for everybody. Best quality, but needs a key and payment for a basic button.

For reading aloud: **the browser's own voices** (`speechSynthesis`; chosen: free, nothing leaves the device where the voice is local) over DeepSeek's paid voices, which can come later as a better voice.

### How it is built

- **API**: the profile loads `speech-to-text`, `-sensevoice` and `-deepseek`, with `defaultProvider: sensevoice-local`. DSH's own default `auto` is not used: it takes the paid cloud as soon as a DeepSeek key is set.
  - `POST /v1/audio/transcriptions`: the shape of OpenAI's (multipart `file`, `language`), answers `{ text }`. WAV, 16 kHz, mono, at most 120 s and 4 MB. A message for each refusal: too long, no speech, busy, not set up.
  - `GET /v1/agents/voice`: ready or not, where, download progress, limits. `POST /v1/agents/voice/setup` and `PUT /v1/agents/voice`: admin, or the owner of a local edition.
  - DSH's queue takes 4 recordings; the fifth gets "busy, try again".
- **Web**: `src/ui/shared/use-recorder.ts` (record, resample, WAV; from DSH), `src/ui/chat/VoiceInput.tsx` (button and bar, given to `Composer`), `src/ui/shared/ReadAloud.tsx`, `src/chat/speech-text.ts` (Markdown to words; pure, tested). No bot imports. The BFF allow-list gets the four routes; the recording passes through and is not kept.
- **Desktop app**: `desktop/sessions.mjs` refuses microphones today. It allows sound only (never the camera) for the page of the Agentry in this window. `desktop-assemble.sh` keeps `sherpa-onnx` for the target system.
- **Limits said in words:** a browser gives a microphone only to `https` or `localhost`. On a plain `http` LAN address the button says "Voice needs an https address". The Linux desktop app may have no voices; then there is no speaker icon.

### Done when

Unit tests for the WAV, the words and the refusals pass; ten English sentences of the user are understood on a computer and on the iPhone over Tailscale; a recording is in no log; with DeepSeek's key set and local chosen, nothing goes to DeepSeek.

## Stage 2: faster and safer work on a screen

### What our own test says

Real Windows, Sonnet 5.6, 2026-12-25, one run each:

| Job | Whole | The model | Our tools and the rest |
|---|---|---|---|
| Excel table | 28.0 s | 9.2 s | 18.7 s |
| New file in VS Code | 29.2 s | 13.2 s | 16.0 s |
| Read small text | 8.8 s | 6.8 s | 2.0 s |

So the first gain is in our tools when they type, not in fewer questions to the model.

### Parts, in this order

1. **Measure.** Agentry Link notes how long each part of an action took: reading the parts, the action, waiting for the window to be still, the picture. Only times, never content. A small script prints them. The next two parts follow what it shows.
2. **Shorter waits.** Suspects from the code: Link reads up to 2,000 parts of the window for each check, twice for a table; it waits for the picture to be still after each action. Ideas: read only the cells that were typed; ask for the picture only at the end of `computer_steps`. Target: half of the tool time in the Excel job, with the same result.
3. **Esc twice stops the agent**, within one second. It refuses all actions until the person allows them again, in the app or the tray; the windows stay ticked. On Windows raw input says which keyboard a key came from, and for keys made by programs there is none; agents press Escape themselves. (Built so instead of with a keyboard hook, which would hold up every key of the person while the app is busy.) The key still reaches the window. `Ctrl+Alt+S` stays and also stops sharing. For DSH's computer use on This computer, the same keys press the tray's Stop. On Linux (GNOME) it is tried first; without a safe way, only the tray and `Ctrl+C` stay, and the docs say so. In a sandbox's desktop, Take control is the stop.
4. **A picture only when needed.** The descriptions of the tools say to leave it out in the middle of a job.

Not in this stage: running steps while the model still writes them. Our agents call tools through MCP and through other brains (Claude Code, Codex), which give us a call only when it is complete. Only Agentry's own loop in stage 3 could do it.

### Done when

The Excel job runs five times before and after, all right, with the times in the document; Esc twice stops a running `computer_steps` before its next step; an agent's own Escape does not; the desktop score is still 20 of 20.

### Measured, 2026-12-26

Real Excel, no agent: read, type six formulas, click, Ctrl+B, read. Old and new in turns on the same computer.

| | Old (4 runs) | New (5 runs) |
|---|---|---|
| Middle value | 9.9 s | 6.9 s |
| All values right | 4 of 4 | 5 of 5 |

- The target, half the time, was not reached. What is left is Windows: one read of the window takes about 0.5 s, and there are five in this job; the driver moves its cursor for 0.5 s before a click by position.
- The largest single wait was a wireless mouse that sends tiny movements by itself. Link took it for the person and waited up to 4 s before a key.
- Excel lost a cell in 9 of 15 tables; with 120 ms after each cell in 0 of 10 (five in a trial, five above).
- Found on the way: text for a cell cut off at the edge went into the cell selected before. Now Link looks first, and refuses.
- Three Escapes sent by a program did not stop anything. A press on a real keyboard is still to be tried.

## Stage 3: Talk mode

A chat where the person speaks without clicking for every sentence, hears short answers, and can interrupt.

### What the person sees

- **Talk** in a chat's menu opens a bar: Listening, Thinking, Working, Speaking, with Mute and End. It is meant for a phone too.
- A pause of about 0.7 seconds ends a sentence, and it is sent. The words show in the chat as a normal message.
- Speaking while Agentry speaks makes it quiet. **"Stop"** ends the work at once, without asking a model.
- **Short commands** go to the window used last in this chat, without a model: scroll down or up, next or previous tab, go back, undo, zoom in or out. Only a sentence that is exactly one of these. "Undo" and the others go through the same share and approval as every action. With no window used in this chat, the sentence is a normal message.
- An approval shows its card and says "I need your OK on the screen". Rule 5: a click, never a voice.
- It ends after 5 minutes of silence, when the page is hidden, or with End.

### Approaches

1. **Our own parts** (chosen first): stage 1's speech, a fast model of the person's choice, our tools, the browser's voice. No new key, the sound stays home, works with every brain. Slower: it waits for the end of a sentence.
2. **A realtime model** (OpenAI Realtime or Gemini Live): hears, sees and speaks in one connection, and can act while the person still talks. Needs a key of theirs, streams voice and screen to a cloud, and has limits: Google's docs name about 2 minutes for sound with video unless older context is compressed, and one picture a second. Prices were not clear in what was found and must be read again before building.
3. Freefall as the engine. Its ideas are good (short commands, a fast model for small questions, Esc twice), but it is 10 days old, its Windows version is a preview with open reports of "ok" while nothing was typed, and it would be a second agent beside ours.

After approach 1 works, **a trial of approach 2** of at most a few days, behind a switch, with one provider the user has a key for: the same five jobs, compared by time, errors and cost. The user decides then whether it stays.

### How it is built

- **Web**: `src/ui/chat/TalkBar.tsx` over a small state machine in `src/chat/talk.ts` (pure, tested: listening, thinking, working, speaking, stopped). The end of a sentence is found in the browser from the sound level, so silence is never sent.
- **API**: `POST /v1/agents/sessions/{id}/command` runs one short command in the window used last, through the computers gate, and adds a line to the chat so that the model knows of it. The list of commands is in the API, so other clients have it too.
- **Answers for the ear:** a message from Talk mode carries `spoken: true`; the agent's instructions then ask for one or two sentences, with the rest in the text.
- Echo: the browser's echo cancelling is on. If it still hears itself on speakers, Listening pauses while Speaking, and a tap interrupts.

### Done when

Five spoken jobs work on the computer and the iPhone; "stop" ends a running action in under a second after the word is understood; a sentence that only contains "scroll down" does not scroll; the time from the end of a sentence to the first spoken word is measured and written here.

## Order and size

| Stage | Repositories | Size |
|---|---|---|
| 1 Speak and listen | API, web, desktop | M |
| 2 Faster and safer screen | sandbox (Link), desktop | M |
| 3 Talk mode | API, web | L |
| 3b Trial of a realtime model | API, web | M, then a decision |

Stages 1 and 2 do not need each other. Stage 3 needs 1, and is much better after 2.

## Left out

- A wake word ("Hey Agentry") and an always-on microphone.
- Malay and other languages. The API keeps `language`, so a Whisper model can be added as another provider of DSH's service.
- Voice messages in Telegram, phone calls, meeting notes.
- A voice of its own for each bot, and paid voices.
- A picture of where the agent will click, drawn over the person's screen (Freefall and Skydive have it).

## Not known yet

- How well SenseVoice hears the user's English, and how long a small server needs for a sentence. This is tried first in stage 1, before any button is built.
- Whether SenseVoice may run in the packaged Windows app (its worker is a separate Node process).
- Why typing in Excel takes 18 seconds. The parts in stage 2 are guesses until part 1 has measured it.
