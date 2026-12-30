# Publishing a site

An agent or bot can put a website you describe online at a real address. You approve before anything is uploaded.

## One-time setup: pick a host

Open **Published** → **Where it can go**.

| Host | What you need | Address you get |
|---|---|---|
| Netlify | Press **Connect Netlify**, paste a personal access token (create one at app.netlify.com/user/applications). Saved in the Vault as `NETLIFY_TOKEN`. | `https://<name>-<4 hex>.netlify.app` |
| Vercel | Press **Connect Vercel**, paste an access token (vercel.com/account/tokens). Saved in the Vault as `VERCEL_TOKEN`. | `https://<name>-<6 hex>.vercel.app` |
| Agentry link | The API server's administrator sets `AGENTRY_PUBLIC_URL` (where the API is reachable from outside) and restarts it. No token. | `<AGENTRY_PUBLIC_URL>/p/<name>-<6 hex>/` |

A saved token can be used by every agent and bot. **Disconnect** removes it; sites already online stay up.
Tried locally without Netlify or Vercel? Use an Agentry link with `AGENTRY_PUBLIC_URL=http://127.0.0.1:3080`; the address only works on that computer.

## Publish

1. **Published** → **Publish a site**. Describe the site, or start from Landing page, Portfolio, Event page, Link list, Docs or Calculator.
2. Choose who builds it (a bot, in Bot mode) and where it goes, then **Build and publish**.
3. The agent builds the folder (it needs an `index.html` at the top) and calls `publish_site`.
4. **Approve in the chat.** The card shows the file count and what was left out.
5. The site appears under **Your sites** (and as a stand in the office showroom).

You can also just ask in any chat: "Build a one-page site about … and publish it."

## Your own domain

For sites on Netlify and Vercel. In **Published**, press **@** beside the site and type the domain, such as `shop.example.com`.
Agentry shows one or two DNS records. Add them where you bought the domain:

| Where | Page |
|---|---|
| GoDaddy | My Products → the domain → DNS → Add New Record |
| Others | Usually DNS, DNS records or Zone editor |

Copy **Name** and **Value** as they are shown. The window looks again every 15 seconds and says **Live** when the domain works. New records can take up to a day.
Agentry never needs the sign-in of your domain company.

- For the domain alone (`example.com`) the record has the name `@` and the type A. Remove an older A record with the name `@` first: it would send some visitors to the old place.
- On Netlify a domain also needs a TXT record that shows it is yours.
- Publishing the site again keeps its domain. **Remove** takes the domain away; delete the records yourself.
- An Agentry link cannot have its own domain.

## From the canvas

**Publish** in a slide or page's canvas header opens a confirmation: choose where (only hosts you have set up are listed), a name, and **Publish**. Nothing goes online until you press it. The page is uploaded as it is shown (slides as a standalone deck). Afterwards a **Live** chip shows the address with Open and Copy, and the button reads **Update**: publishing again with the same name updates the same address. An Agentry link is offered once a site has been published to one.

## Change or remove

- **Change** on a site opens the chat that made it. Asking for the same name again updates the same address.
- **Unpublish** takes it offline (Netlify site or Vercel project deleted, or the stored files removed).

## Never uploaded

`.env*`, `*.pem`, `*.key`, `id_*`, `.git`, `node_modules`, `.agentry*`, files over 25 MB. At most 2,000 files and 50 MB in all.

## If it says there is nowhere to publish

Connect Netlify or Vercel, or ask the administrator to set `AGENTRY_PUBLIC_URL`. A token the Vault refuses (HTTP 401/403 from the host) needs replacing: **Replace token**.
