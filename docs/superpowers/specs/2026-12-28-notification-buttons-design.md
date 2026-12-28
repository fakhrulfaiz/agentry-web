# Answer from the notification

Agreed with the user 2026-12-28 (Approve and Reject in the notification). A browser's notification gets the buttons that Slack, Teams and the other paired accounts already have.

## Checked in DSH first

DSH 0.4.0-rc.1 has no Web Push. `chromoany/dsh-notify-me` sends notifications for DSH's own page and knows neither our approvals nor our sign-in. Our Notifier already makes the buttons (`NotifyItem.buttons`) and answers them (`press`); only the browser's part is missing.

## What the person sees

- **An approval**: Approve and Deny. "Always allow" stays in Agentry (Chrome shows two buttons).
- **A question with one or two choices**: the choices. With more, a tap opens it.
- **A problem**: its first two buttons (Retry, Run now, Dismiss).
- After a button: the notification goes. When it could not be done (signed out, no network, already answered elsewhere), one notification says so in the server's words, and a tap on it opens the chat.
- **iPhone, iPad, Safari, Firefox**: browsers without buttons ignore them; a tap opens the chat, as today. (No source says that Safari shows them; reports of 2023 and OneSignal's table say it does not.)
- Settings, Notifications: one switch, **Buttons in notifications**, on. Off sends none.

## Safety

- **Never approve what you cannot read.** When the text was cut (`brief`, or left out because the message was too big), or is a sign-in or a key, there is no Approve; Deny stays for a cut approval.
- The push message carries only button names and the id of the question. It gives no right: the answer goes through the web app with the person's own session, so a signed-out browser, another person's session or a deleted chat cannot answer.
- The service worker has no page, so no CSRF token. It asks for one: `GET /api/auth/csrf-token`, signed in only, `Cache-Control: no-store`, never with CORS headers, and refused unless `Sec-Fetch-Site` is `same-origin`. Then a normal POST with the header; the proxy's checks stay as they are.
- `POST /agents/notifications/press { value }` on the API: `press` of the Notifier for the signed-in owner. It already checks that the question belongs to one of the owner's chats and is still waiting. Answers `{ object, done, message }`.
- Whether Android asks to unlock the phone before a button of a web notification works is not known. The switch is there for people who do not want it.

## How it works

- `PushMessage` gets `actions?: [{ action, title }]` (at most two; `action` is the button's value, titles at most 24 characters). A summary of several things and a finished answer have none.
- `press(owner, value)`: the paired accounts call it with their binding's owner. It tells the caller whether something was done, besides the words.
- `public/sw.js`: shows `actions`; on `notificationclick` with an `action` it answers, else opens as today. It still caches nothing.
- When a question was answered elsewhere, its notification stays, as today: a push that shows nothing would cost the browser's permission.

## Tests

API: which items carry which actions; a cut text has no Approve; the switch; press by another owner does nothing; an answered question says so. Web: the service worker's click with an action (posts with the token), a failure shows one notification with the link, no action opens as before; the token route refuses signed-out and cross-site calls. A try with headless Chromium and a real push message through the browser's DevTools.
