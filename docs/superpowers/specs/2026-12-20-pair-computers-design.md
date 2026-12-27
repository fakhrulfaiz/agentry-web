# Open one computer's Agentry from another (pairing over Tailscale)

Borrowed from OpenMausBot's "Open one computer's bots from another computer" (`docs/desktop-companion.md` in that repo). The computer with the data is the host; the computer you sit at is the client and shows the host's chats, bots and computers in its own window.

## Decisions

- Nothing is reachable until the host turns **Let my other computers connect** on. It is off by default.
- Only the API is shared (the client's own web server talks to the host's API as it already does for a "Server" connection). The host's web server stays on loopback.
- Only Tailscale: the API listens on 127.0.0.1 and on the host's Tailscale addresses, never on every interface. The app never installs, starts or signs in Tailscale; it reads `tailscale status --json` and says what is wrong (not installed, not running, signed out, MagicDNS off).
- Being on the tailnet is not enough: a client pairs with a one-time code and gets its own key, which the host lists and can sign out (revoke).
- The client adds the host as a normal Server connection (existing rules: `.ts.net` over http allowed, or https), with the key it got from the code.

## Stages

1. **API** (`dsh-agents-api`): device keys kept as hashes in `devices.json` beside the database; authenticator that accepts them; routes `GET/DELETE /agents/devices`, `POST /agents/devices/pairing` (admin: one-time code, 12 characters, 10 minutes), `POST /agents/devices/redeem` (no key: code and a name in, a key out; 5 wrong tries a minute per server, then 429); the server descriptor says `devices: true`.
2. **Host in the desktop app**: Tailscale probe, listen on the tailnet addresses when the switch is on (restart the API with `AGENTRY_LISTEN_HOSTS`, host names added to trusted hosts), bridge actions for the web Settings.
3. **Settings → General** in the web app (desktop only for the switch): the switch, the address, Add a computer (code and link, expiry), the list of computers with Sign out.
4. **Client**: Servers window gets Connect with a link or address and code; it redeems and saves the connection.

## Not in this design

Phone pairing, Tailscale Funnel/relay, Keycloak servers (unchanged: key only).
