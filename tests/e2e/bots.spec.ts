import { expect, test, type Page } from '@playwright/test'

const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 4019}`
const KEY = 'agk_test'
const AUTH = { headers: { Authorization: `Bearer ${KEY}` } }

// With bots off (`MOCK_FEATURES_DISABLE=bots`) the bot pages answer 404, so the page tests do not apply.
const BOTS_OFF = process.env.MOCK_FEATURES_DISABLE === 'bots'

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/__mock/reset`)
})

async function signIn(page: Page) {
  await page.goto('/login')
  await page.getByLabel('API key').fill(KEY)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('/')
}

test('bots flow: evolve an agent and chat with the new bot', async ({ page, request }) => {
  test.skip(BOTS_OFF, 'bot pages are off')
  await signIn(page)

  await page.goto('/agents')
  await page.getByRole('button', { name: 'More for Ada' }).click()
  await page.getByRole('menuitem', { name: 'Evolve to bot' }).click()
  await page.getByRole('checkbox', { name: 'Open its chat' }).check()
  await page.getByRole('button', { name: 'Make bot', exact: true }).click()
  await expect(page).toHaveURL(/\/c\/sess_mock\d+$/)

  const bots = await (await request.get(`${MOCK}/v1/bots`, AUTH)).json() as {
    data: Array<{ id: string; source_agent_id: string; handle: string }>
  }
  const evolved = bots.data.find((bot) => bot.source_agent_id === 'agent_ada')
  expect(evolved).toBeDefined()
  expect(evolved?.handle).toBe('ada')

  await page.goto(`/bots/${evolved?.id ?? ''}`)
  await expect(page.getByRole('heading', { level: 1, name: /Ada/ })).toBeVisible()
  const composer = page.getByRole('combobox', { name: 'Message input' })
  await composer.fill('summarize this')
  await composer.press('Enter')

  const answer = page.getByText('Ada summarized this.')
  await expect(answer).toBeVisible()
  await expect(answer).toHaveCount(1)
})

test('bots wire: a busy room queues a line without answering or handing off', async ({ request }) => {
  const rooms = await (await request.get(`${MOCK}/v1/rooms`, AUTH)).json() as {
    data: Array<{ id: string }>
  }
  const target = rooms.data.find((row) => row.id === 'room_team') ?? rooms.data[0]
  expect(target).toBeDefined()

  const roomUrl = `${MOCK}/v1/rooms/${target.id}`
  const before = await (await request.get(roomUrl, AUTH)).json() as { active_bot_id: string | null }
  const beforeMessages = await (await request.get(`${roomUrl}/messages`, AUTH)).json() as { data: unknown[] }

  await request.post(`${MOCK}/__mock/room-busy`, { data: { id: target.id, busy: true } })
  const wire = await (await request.post(`${roomUrl}/messages`, {
    headers: AUTH.headers,
    data: { text: 'queued while busy' },
  })).json() as { responders: string[]; queued: boolean; ambiguous: boolean }

  expect(wire.responders).toEqual([])
  expect(wire.queued).toBe(true)
  expect(wire.ambiguous).toBe(false)

  const after = await (await request.get(roomUrl, AUTH)).json() as { active_bot_id: string | null }
  expect(after.active_bot_id).toBe(before.active_bot_id)
  const afterMessages = await (await request.get(`${roomUrl}/messages`, AUTH)).json() as { data: unknown[] }
  // Only the user's line was stored; no answer was produced while busy.
  expect(afterMessages.data).toHaveLength(beforeMessages.data.length + 1)
})

test('bots layout: the composer docks at the bottom and the title stays compact', async ({ page }) => {
  test.skip(BOTS_OFF, 'bot pages are off')
  await signIn(page)
  for (const size of [{ width: 1392, height: 800 }, { width: 390, height: 780 }]) {
    await page.setViewportSize(size)
    await page.goto('/bots/bot_ada')
    const composer = page.getByRole('combobox', { name: 'Message input' })
    await expect(composer).toBeVisible()
    await expect.poll(async () => (await composer.boundingBox())?.y ?? 0).toBeGreaterThan(size.height - 160)
    const title = page.getByRole('heading', { level: 1 })
    expect(await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(24)
  }
})
