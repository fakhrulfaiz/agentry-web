import { expect, test, type Page } from '@playwright/test'

/**
 * F1 end to end against the mock Agentry API (see `mock/agentry-mock.ts` for
 * the scripted replies and the `/__mock/*` test hooks) and `next dev` in apikey
 * mode. Started by playwright.config.ts.
 */
const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 4019}`
const KEY = 'agk_test'

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/__mock/reset`)
})

async function signIn(page: Page) {
  await page.goto('/login')
  await page.getByLabel('API key').fill(KEY)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('/')
}

const composer = (page: Page) => page.getByRole('combobox', { name: 'Message input' })
const assistantMessages = (page: Page) => page.getByTestId('assistant-message')

/** Starts a chat from `/` and waits for its page. */
async function startChat(page: Page, text: string) {
  await expect(page.getByRole('combobox', { name: 'Model' })).toContainText('mock-model')
  await composer(page).click()
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/c\/[A-Za-z0-9_-]+$/)
}

/** The label of a finished turn's fold: "Worked for 8s · 2 commands" or "Thought for 8s". */
const FOLD = /^(Worked( for [^·]+)?( · [^·]+)+|Thought( for .+)?)$/
/** One reasoning row, not the fold. */
const THOUGHT = /^Thought(?!.* · \d+ steps?$)/

/** A turn folds its thoughts, tools and subagents into one line for each stretch between two texts; open every one. */
async function openWork(page: Page) {
  const folds = page.getByTestId('turn-group')
  await expect(folds.first()).toBeVisible()
  for (const fold of await folds.all()) {
    const line = fold.getByRole('button').first()
    if ((await line.getAttribute('aria-expanded')) !== 'true') await line.click()
  }
}

/** Records (in `window.__sawBusyAnswer`) whether an assistant message containing `text` was ever shown while still streaming. */
async function watchBusyAnswer(page: Page, text: string) {
  await page.evaluate((needle) => {
    const w = window as unknown as { __sawBusyAnswer?: boolean }
    w.__sawBusyAnswer = false
    const check = () => {
      for (const m of document.querySelectorAll('[data-testid="assistant-message"][aria-busy="true"]')) if (m.textContent?.includes(needle)) w.__sawBusyAnswer = true
    }
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-busy'] })
  }, text)
}

async function sendInChat(page: Page, text: string) {
  await composer(page).click()
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

test('apikey sign-in, then a new chat streams the scripted reply', async ({ page }) => {
  const cspViolations: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy/i.test(m.text())) cspViolations.push(m.text())
  })
  const first = await page.goto('/')
  const headers = first?.headers() ?? {}
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(headers['content-security-policy']).toContain("img-src 'self' data:")
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
  await expect(page).toHaveURL(/\/login$/)
  await signIn(page)
  await startChat(page, 'Hello there')

  await expect(page.getByRole('article', { name: /user/i }).getByText('Hello there')).toBeVisible()
  const reply = assistantMessages(page).last()
  await expect(reply).toContainText('Hello from the mock Agentry API.')
  await expect(reply).toContainText('You said: Hello there')
  await expect(reply.locator('pre')).toContainText('const ok = true')
  // The new chat is in the sidebar under its first message.
  await expect(page.getByRole('link', { name: 'Hello there' })).toBeVisible()
  await expect(composer(page)).toBeFocused()
  expect(cspViolations).toEqual([])
})

test('reopening a chat shows the full history once: user, tool and assistant', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'Use a tool please')
  await expect(assistantMessages(page).last()).toContainText('I searched and found 3 results')

  await page.reload()
  await expect(assistantMessages(page).last()).toContainText('I searched and found 3 results')
  await page.waitForTimeout(1000) // let the replay settle
  const users = page.getByRole('article', { name: /user/i })
  await expect(users).toHaveCount(1)
  // The bubble's text only: the row also holds the hover actions (Retry, Edit, Copy).
  await expect(users.getByText('Use a tool please', { exact: true })).toHaveCount(1)
  // A turn with a single tool call is not folded: its card shows directly.
  await expect(page.getByRole('button', { name: FOLD })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /search/ })).toHaveCount(1)
  await expect(assistantMessages(page)).toHaveCount(1)
  await expect(assistantMessages(page)).toHaveText(/^I searched and found 3 results: alpha, beta and gamma\.$/)
})

test('a sent message shows a thinking row until the reply starts', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'Hello there')
  await expect(assistantMessages(page).last()).toContainText('You said: Hello there')
  // The first turn is over before the next message, so the slow reply is its own turn.
  await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)

  await sendInChat(page, 'slow reply please')
  await expect(page.getByTestId('thinking')).toContainText('Thinking…')
  await expect(assistantMessages(page).last()).toContainText('word1')
  await expect(page.getByTestId('thinking')).toHaveCount(0)
})

test('a long reopened chat has one scrollbar and keeps the composer at the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 })
  await signIn(page)
  await startChat(page, 'Use a tool please')
  await expect(assistantMessages(page)).toHaveCount(1)

  // A history long enough for the hidden Trajectory view to outgrow the pane.
  for (let i = 0; i < 6; i++) {
    await sendInChat(page, `Use a tool please number ${i}`)
    await expect(assistantMessages(page)).toHaveCount(i + 2)
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
  }

  await page.reload()
  await expect(assistantMessages(page).last()).toContainText('I searched and found 3 results')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const main = document.querySelector('[role="main"]')
        const pane = document.querySelector('[data-testid="trajectory-pane"]')
        const box = document.querySelector('[aria-label="Message input"]')?.getBoundingClientRect()
        return {
          pageScrolls: main === null || main.scrollHeight > main.clientHeight + 1,
          paneOverflows: pane === null || pane.scrollHeight > pane.clientHeight + 1,
          composerAtBottom: box !== undefined && box.bottom <= window.innerHeight + 1 && box.top >= 0,
        }
      }),
    )
    .toEqual({ pageScrolls: false, paneOverflows: false, composerAtBottom: true })
})

/** Elements in the conversation that stick out of its column, and whether the page scrolls sideways. */
async function overflow(page: Page) {
  return page.evaluate(() => {
    const log = document.querySelector('[role="log"]')
    if (!log) return { missing: true, outside: [] as string[], pageScrolls: false }
    const column = log.getBoundingClientRect()
    const outside: string[] = []
    for (const el of Array.from(log.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect()
      if (r.width <= 1 || r.height <= 1) continue // visually hidden helpers
      if (r.left < column.left - 1 || r.right > column.right + 1) outside.push(`${el.tagName}.${(el.className || '').toString().slice(0, 40)} ${Math.round(r.left)}-${Math.round(r.right)}`)
    }
    const root = document.scrollingElement ?? document.documentElement
    return { missing: false, outside, pageScrolls: root.scrollWidth > root.clientWidth }
  })
}

test('a web lookup shows thinking, tool cards and a streamed answer as it happens, in the column', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page)
  await watchBusyAnswer(page, 'The latest stable Node.js release')
  await startChat(page, 'Look up the latest Node.js release on the web')

  // Live, before the turn ends: compact steps (the default) show the running turn as one live line,
  // "<current step> · N steps · 5s", instead of every thought and tool card.
  const live = page.getByRole('button', { name: /· \d+ steps? · \d/ })
  await expect(live.first()).toBeVisible()
  expect(await page.getByRole('button', { name: /^Thinking…$/ }).count()).toBeLessThanOrEqual(1)
  // The answer streams in: seen while still busy, then complete. The busy window can be shorter than
  // Playwright's polling, so an observer in the page records whether it was ever on screen.
  await page.waitForFunction(() => (window as unknown as { __sawBusyAnswer?: boolean }).__sawBusyAnswer === true, undefined, { timeout: 20_000 })
  await expect(assistantMessages(page).last()).toContainText('pre-release alpha')

  // Done: the live line becomes the fold; inside, reasoning is one line each and the tools are there.
  await expect(live).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Thinking…/ })).toHaveCount(0)
  await openWork(page)
  await expect(page.getByTestId('reasoning-header')).toHaveCount(3)
  await expect(page.getByRole('button', { name: /web_search/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /web_fetch/ })).toHaveCount(1)
  await expect(assistantMessages(page)).toHaveCount(1)
  await expect(assistantMessages(page)).not.toContainText('Let me')

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => overflow(page), { message: `overflow at ${width}px` }).toEqual({ missing: false, outside: [], pageScrolls: false })
    const header = page.getByTestId('reasoning-header').first()
    const label = header.getByText('Thought', { exact: true })
    // One line: the label is no taller than the header row.
    const [lb, hb] = [await label.boundingBox(), await header.boundingBox()]
    expect(lb && hb && lb.height <= hb.height + 1 && lb.height < 30).toBe(true)
  }

  // Reopened from history: the same, once.
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.reload()
  await expect(assistantMessages(page).last()).toContainText('v26.13.0')
  await page.waitForTimeout(1000) // let the replay settle
  await openWork(page)
  await expect(page.getByTestId('reasoning-header')).toHaveCount(3)
  await expect(page.getByRole('button', { name: /web_search/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /web_fetch/ })).toHaveCount(1)
  await expect(assistantMessages(page)).toHaveCount(1)
})

test('the Trajectory view shows the turn, its tool rows and an inspector, and reveals a record in the chat', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page)
  await startChat(page, 'Look up the latest Node.js release on the web')
  await expect(assistantMessages(page).last()).toContainText('v26.13.0')
  const views = page.getByRole('group', { name: 'Views' })
  await views.getByRole('button', { name: 'Trajectory' }).click()
  await expect(composer(page)).toHaveCount(0)
  // It opens as a story; the times and rows are under Details.
  await expect(page.getByTestId('story-line').first()).toContainText('You asked')
  await page.getByRole('radio', { name: 'Details' }).click()
  const turn = page.getByRole('region', { name: 'Turn 1' })
  for (const label of ['Input', 'Output', 'Think', 'Time']) await expect(turn.getByText(label, { exact: true })).toBeVisible()
  const fetchRow = page.getByTestId('trajectory-row').filter({ hasText: 'web_fetch' })
  await expect(fetchRow).toBeVisible()
  await expect(page.getByTestId('trajectory-span')).toHaveCount(1) // the turn; items have no timing

  await fetchRow.click()
  const details = page.getByRole('complementary', { name: 'Event details' })
  await expect(details.getByText('web_fetch', { exact: true })).toBeVisible()
  await expect(details.getByRole('region', { name: 'Timing' })).toContainText('Not recorded')

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => {
      const root = document.scrollingElement ?? document.documentElement
      return root.scrollWidth > root.clientWidth
    }), { message: `page scrolls sideways at ${width}px` }).toBe(false)
  }
  // Narrow: the details are a drawer; Show in chat goes back to the chat at that call.
  await page.getByRole('dialog', { name: 'Event details' }).getByRole('button', { name: 'Show in chat' }).click()
  // The chat stayed mounted (its empty editor has no height of its own): the pane is shown and live again.
  await expect(page.getByTestId('chat-pane')).toBeVisible()
  await expect(page.getByTestId('chat-pane')).not.toHaveAttribute('inert')
  await expect(composer(page)).toHaveCount(1)
  await expect(page.locator('[data-item-id]').filter({ has: page.getByRole('button', { name: /web_fetch/ }) })).toBeInViewport()

  // The chosen view is remembered for this chat. On a phone it is behind ⋯, and the pill is only the way back.
  await expect(views).toHaveCount(0)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: 'Trajectory' }).click()
  await expect(views).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Turn 1' })).toBeVisible()
})

test('a delegated subagent shows live status, then expands to its own activity', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'Please delegate this to a subagent')
  await expect(assistantMessages(page).last()).toContainText('I asked a researcher')
  await openWork(page)
  // The `subagent` tool card is there too; the subagent card is its own.
  await expect(page.getByRole('button', { name: /subagent Research the question/ })).toBeVisible()
  const header = page.getByTestId('subagent-card').getByRole('button', { name: /Research the question/ })
  // The parent turn is over; the child still works and the card follows it.
  // The fold can form while the child still works; open it again if it re-forms closed.
  await expect(async () => {
    await openWork(page)
    await expect(header).toContainText('Done', { timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await expect(header).toContainText(/\d+s/)

  await header.click()
  const activity = page.getByTestId('subagent-activity')
  await expect(activity.getByRole('button', { name: /glob/ })).toBeVisible()
  await expect(activity.getByRole('button', { name: /^Thought/ })).toBeVisible()
  await expect(activity.getByTestId('assistant-message').last()).toContainText('Found 2 Markdown files')

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => overflow(page), { message: `overflow at ${width}px` }).toEqual({ missing: false, outside: [], pageScrolls: false })
  }

  // Reopened: the card comes back from GET .../subagents, once.
  await page.reload()
  await expect(page.getByTestId('subagent-card')).toHaveCount(1)
  await expect(page.getByTestId('subagent-card')).toContainText('Done')
})

test('the chat title menu stars a chat; it stays under Starred after a reload', async ({ page }) => {
  await signIn(page)
  // A blank new chat has no title in its top bar.
  await expect(page.getByTestId('top-bar').first()).toHaveText('')
  await startChat(page, 'Keep this chat')
  await expect(assistantMessages(page).last()).toContainText('You said: Keep this chat')

  await page.getByRole('button', { name: 'Keep this chat', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Star' }).click()
  const starred = page.getByRole('group', { name: 'Starred' })
  await expect(starred.getByRole('link', { name: 'Keep this chat' })).toBeVisible()

  await page.reload()
  await expect(starred.getByRole('link', { name: 'Keep this chat' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Recents' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Keep this chat', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Unstar' })).toBeVisible()
})

test('approval card: focus starts on Allow, and Allow resumes the turn', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'Please approve the cleanup')
  const card = page.getByRole('group', { name: 'Approval needed' })
  await expect(card).toContainText('Allow delete_files to remove /tmp/mock?')
  const allow = card.getByRole('button', { name: 'Allow' })
  await expect(allow).toBeFocused()
  await allow.click()
  await expect(assistantMessages(page).last()).toContainText('Done. I deleted the files.')
  await expect(card).toHaveCount(0)
})

test('question card: an option answers the question', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'Ask me a question')
  const card = page.getByRole('group', { name: 'Question' })
  await expect(card.getByRole('radio', { name: 'Red' })).toBeFocused()
  await card.getByRole('radio', { name: 'Blue' }).check()
  await card.getByRole('button', { name: 'Send answer' }).click()
  await expect(assistantMessages(page).last()).toContainText('You picked Blue.')
})

test('Stop interrupts a slow turn mid-stream', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'slow please')
  await expect(assistantMessages(page).last()).toContainText('word3')
  // The progress line above the message box has a Stop of its own; this is the one in the box.
  await page.getByRole('button', { name: 'Stop', exact: true }).last().click()
  await expect(page.getByText('Stopped')).toBeVisible()
  // The waiting row ends with the turn; the notice explains what happened.
  await expect(page.getByTestId('thinking')).toHaveCount(0)
  const text = await assistantMessages(page).last().textContent()
  await page.waitForTimeout(1500)
  await expect(assistantMessages(page).last()).toHaveText(text ?? '')
  expect(text).not.toContain('word60')
})

test('reconnects after the stream drops and finishes the reply without duplicated text', async ({ page, request }) => {
  await signIn(page)
  await startChat(page, 'slow reply')
  await expect(assistantMessages(page).last()).toContainText('word2 ')

  const resumed = page.waitForRequest((r) => r.url().endsWith('/stream') && r.headers()['last-event-id'] !== '0')
  await request.post(`${MOCK}/__mock/drop`)
  await expect(page.getByRole('status').filter({ hasText: 'Reconnecting…' })).toBeVisible()
  const retry = await resumed
  expect(Number(retry.headers()['last-event-id'])).toBeGreaterThan(0)

  await expect(assistantMessages(page).last()).toContainText('word60', { timeout: 60_000 })
  await expect(page.getByText('Reconnecting…')).toHaveCount(0)
  const text = (await assistantMessages(page).last().textContent()) ?? ''
  const expected = Array.from({ length: 60 }, (_, i) => `word${i + 1}`).join(' ')
  expect(text.replace(/\s+/g, ' ').trim()).toBe(expected)
})

test('reconnect after background shows completed turn', async ({ page, request }) => {
  await signIn(page)
  await startChat(page, 'Please approve the cleanup')
  const card = page.getByRole('group', { name: 'Approval needed' })
  await expect(card).toBeVisible()
  const sessionId = page.url().split('/c/')[1]

  // Hide the page and cut the stream: retries fail and back off.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.route('**/api/agentry/sessions/*/stream', (route) => route.abort())
  await request.post(`${MOCK}/__mock/drop`)

  // Finish the turn while the page is in the background.
  const session = await (
    await request.get(`${MOCK}/v1/agents/sessions/${sessionId}`, { headers: { authorization: `Bearer ${KEY}` } })
  ).json()
  const approvalId = session.required_actions[0].id
  await request.post(`${MOCK}/v1/agents/sessions/${sessionId}/events`, {
    headers: { authorization: `Bearer ${KEY}` },
    data: { events: [{ type: 'agent.session.input.approval_response', id: approvalId, decision: 'approve' }] },
  })
  await page.waitForTimeout(4_000) // retries are now backing off for several seconds
  await expect(page.getByText('Done. I deleted the files.')).toHaveCount(0)

  // Show the page: it reconnects at once and shows the completed turn.
  await page.unroute('**/api/agentry/sessions/*/stream')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(assistantMessages(page).last()).toContainText('Done. I deleted the files.', { timeout: 3_000 })
  await expect(card).toHaveCount(0)
})

test('the next message is added at the end, about 70% down the screen', async ({ page }) => {
  await signIn(page)
  await startChat(page, 'Use a tool please')
  for (let i = 1; i <= 3; i++) {
    await expect(assistantMessages(page)).toHaveCount(i)
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
    if (i < 3) await sendInChat(page, `Use a tool please number ${i}`)
  }
  const place = async () => {
    const [message, box] = [await page.locator('[data-user-message]').last().boundingBox(), await composer(page).boundingBox()]
    return message!.y / box!.y
  }
  await sendInChat(page, 'slow please')
  await expect(assistantMessages(page).last()).toContainText('word1')
  await expect.poll(place).toBeGreaterThan(0.55)
  expect(await place()).toBeLessThan(0.8)
  if (process.env.CHAT_SHOT) await page.screenshot({ path: process.env.CHAT_SHOT })
})

test('sign-out returns to /login and ends the session', async ({ page }) => {
  await signIn(page)
  // The first click can land before the shell hydrates; retry until the menu is open.
  await expect(async () => {
    await page.getByRole('button', { name: /API key user/ }).click()
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await page.waitForURL(/\/login$/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
})

test('no Agentry credential reaches the browser', async ({ page, context }) => {
  const leaks: string[] = []
  page.on('request', (req) => {
    const isLogin = req.url().endsWith('/api/auth/apikey')
    const headers = JSON.stringify(req.headers())
    if (headers.includes(KEY)) leaks.push(`request headers ${req.url()}`)
    if (!isLogin && (req.postData() ?? '').includes(KEY)) leaks.push(`request body ${req.url()}`)
  })
  page.on('response', async (res) => {
    const headers = JSON.stringify(await res.allHeaders())
    if (headers.includes(KEY) || headers.toLowerCase().includes('bearer')) leaks.push(`response headers ${res.url()}`)
    if (res.request().resourceType() === 'eventsource' || res.url().endsWith('/stream')) return
    const body = await res.body().catch(() => Buffer.from(''))
    if (body.toString('utf8').includes(KEY)) leaks.push(`response body ${res.url()}`)
  })

  await signIn(page)
  await startChat(page, 'Use a tool please')
  await expect(assistantMessages(page).last()).toContainText('I searched and found 3 results')
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()

  const html = await page.content()
  expect(html).not.toContain(KEY)
  const storage = await page.evaluate(() => ({
    cookie: document.cookie,
    local: JSON.stringify({ ...localStorage }),
    session: JSON.stringify({ ...sessionStorage }),
  }))
  expect(storage.cookie).not.toContain(KEY)
  expect(storage.cookie).not.toContain('agentry_session') // httpOnly: invisible to scripts
  expect(storage.local).not.toContain(KEY)
  expect(storage.session).not.toContain(KEY)
  for (const cookie of await context.cookies()) expect(cookie.value).not.toContain(KEY)
  const session = (await context.cookies()).find((c) => c.name.startsWith('agentry_session'))
  expect(session?.httpOnly).toBe(true)
  expect(leaks).toEqual([])
})

test('settings: theme and default model are remembered', async ({ page, context }) => {
  await signIn(page)
  await page.goto('/settings')
  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'agentry_theme')?.value).toBe('dark')
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('combobox', { name: 'Default model' }).click()
  await page.getByRole('option', { name: 'mock-large' }).click()
  await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'agentry_model')?.value).toBe('mock-large')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Default model' })).toContainText('mock-large')
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'General', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  await page.goto('/')
  await expect(page.getByRole('combobox', { name: 'Model' })).toContainText('mock-large')
})

test('a project row keeps still under the pointer, also on its arrow', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/agents/projects`, { headers: { authorization: `Bearer ${KEY}`, 'openai-beta': 'agents=v1' }, data: { name: 'Website work' } })
  await signIn(page)
  const arrow = page.getByRole('button', { name: /^(Expand|Collapse) Website work$/ })
  await expect(arrow).toBeVisible()
  const rest = (await arrow.boundingBox())!
  await page.getByRole('link', { name: 'Website work' }).hover()
  await page.waitForTimeout(200)
  const at = (await arrow.boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 5 })
  // Where the arrow is, frame by frame: it must not run from the pointer.
  const places = await arrow.evaluate(async (el) => {
    const seen = new Set<number>()
    const end = performance.now() + 1200
    while (performance.now() < end) {
      seen.add(Math.round(el.getBoundingClientRect().x))
      await new Promise(requestAnimationFrame)
    }
    return [...seen]
  })
  expect(places).toEqual([Math.round(rest.x)])
  await expect(page.getByRole('button', { name: 'Options for Website work' })).toBeVisible()
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.getByText('No chats yet.')).toBeVisible()
})
