import { expect, test, type Page } from '@playwright/test'

const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 4019}`
const KEY = 'agk_test'
const AUTH = { headers: { Authorization: `Bearer ${KEY}` } }

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/__mock/reset`)
})

async function signIn(page: Page) {
  await page.goto('/login')
  await page.getByLabel('API key').fill(KEY)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('/')
}

test('bots flow: evolve an agent, get a room reply and hand off', async ({ page, request }) => {
  await signIn(page)

  await page.goto('/agents')
  await page.getByRole('button', { name: 'More for Ada' }).click()
  await page.getByRole('menuitem', { name: 'Evolve to bot' }).click()
  await page.getByRole('checkbox', { name: 'Social persona' }).check()
  await page.getByRole('checkbox', { name: 'Create a room with this bot' }).check()
  await page.getByRole('button', { name: 'Evolve', exact: true }).click()
  await expect(page).toHaveURL(/\/c\/sess_mock\d+$/)

  const bots = await (await request.get(`${MOCK}/v1/bots`, AUTH)).json() as {
    data: Array<{ id: string; source_agent_id: string; handle: string }>
  }
  const evolved = bots.data.find((bot) => bot.source_agent_id === 'agent_ada')
  expect(evolved).toBeDefined()
  expect(evolved?.handle).toBe('ada')

  const rooms = await (await request.get(`${MOCK}/v1/rooms`, AUTH)).json() as {
    data: Array<{ id: string; kind: string; member_bot_ids: string[] }>
  }
  const room = rooms.data.find(
    (row) => row.kind === 'group' && row.member_bot_ids.includes(evolved?.id ?? ''),
  )
  expect(room).toBeDefined()

  await page.goto(`/bots/rooms/${room?.id ?? ''}`)
  await expect(page.getByRole('heading', { level: 1, name: /Ada/ })).toBeVisible()
  const composer = page.getByRole('textbox', { name: 'Message input' })
  await composer.fill('@ada summarize this')
  await composer.press('Enter')

  const answer = page.getByText('Ada summarized this.')
  await expect(answer).toBeVisible()
  await expect(answer).toHaveCount(1)

  await page.getByRole('button', { name: 'Hand off to…' }).click()
  await page.getByRole('menuitem', { name: 'Bob' }).click()
  await expect(page.getByText('Handed off to @bob')).toBeVisible()

  await composer.fill('continue please')
  await composer.press('Enter')
  await expect(page.getByText('Bob took it from here.')).toBeVisible()
})
