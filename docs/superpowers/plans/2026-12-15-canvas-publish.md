# Direct Publish from the canvas (2026-12-15)

User's request: "enhance publish, but at least should ask approval". Today Publish sends a chat message and the agent spends minutes rebuilding files; it can fail.

## Decisions (made by Claude)

- The person's press of Publish opens a confirmation dialog; its Publish button is the approval. No agent turn, no tokens, a few seconds.
- The web sends the page to publish (`html`: for slides the standalone deck from `standaloneHtml`, otherwise the source). The API stores it as `index.html` through the existing publish service (`src/publish/service.ts`), so hosts, the secret filter, limits and the Published list all behave as for `publish_site`.
- Dialog (shared `FormDialog`): Publish to (only usable hosts from the existing Published hosts list; none: a note and a link to Published), Name (default: slug of the title; the address preview updates), a warning line that anyone with the link can open it, Cancel / Publish.
- Same app and same name updates the same address. After publishing the canvas header shows a Live chip with the address (Open, Copy) and Publish reads Update.
- Which sites belong to which app: the publish record keeps `session_id` and `app_id`.

## Tasks

### API (`~/code/dsh-agents-api`)
- [ ] `POST /v1/agents/sessions/{id}/apps/{app_id}/publish` `{ destination, name, html }`, owner-scoped (`requireSession`), the app must exist in that session (404 `app_not_found`); returns what `publish_site` returns (address, destination, id, name, file count, `updated`); 400 unknown destination, 409 `no_host` when none is configured, 413 over the page limit, upstream host errors as the existing tool reports them. Record `app_id` on the published record, expose it in `GET /agents/published` rows.
- [ ] OpenAPI, docs/changes note, CHANGELOG, tests: Review Focus 2, 3.

### Web (`~/code/agentry-web`), after the create form lands
- [ ] `PublishDialog` (shared `FormDialog`) and the Live chip in `CanvasView`; `src/api/client.ts` `publishApp(...)`; allow-list the route; read the hosts the way `PublishHosts`/Published page do.
- [ ] Remove the old "send a chat message" Publish.
- [ ] Tests: Review Focus 1, 4.

## Review Focus

1. Confirming is the only way anything goes online: Cancel, Escape and closing publish nothing.
2. Another owner's session: 404; an app id that is not in the session: 404.
3. A name with slashes, dots or spaces is made safe; an empty name falls back to the title.
4. Publishing twice with the same name updates the same address and says so.
5. A host without its token (Netlify not connected) is not offered.
