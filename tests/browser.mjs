import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const root = mkdtempSync(join(tmpdir(), 'promptdeck-browser-'))
const compiled = process.env.TEST_BUILD === '1'
const safari = process.env.BROWSER === 'webkit'
const server = spawn('bun', [compiled ? 'index.js' : 'server/index.ts'], {
  cwd: compiled ? 'dist' : '.',
  env: { ...process.env, DATA_DIR: root, SEED_EXAMPLES: '1', PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const started = await Promise.race([once(server.stdout, 'data'), once(server, 'exit')])
  const url = started[0].toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert(url, 'Server did not start')
  browser = await (safari ? webkit : chromium).launch({
    ...(!safari && { channel: process.env.CHANNEL || 'chrome' }),
    executablePath: process.env.BROWSER_PATH || undefined,
  })
  const page = await browser.newPage({ viewport: { width: 1366, height: 840 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url() + ' ' + r.status())
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const field = (name) => page.getByLabel(name, { exact: true })
  const first = page.locator('article').first()
  await page.goto(url)
  await btn('Alpine Dreamscape').waitFor()
  assert.equal(await page.locator('article').count(), 12)
  await click('New prompt')
  await click('Image')
  await field('Title').fill('Mixed media')
  await field('Prompt').fill('Track an arc over the water.')
  await field('Category').selectOption('new')
  await field('Name').fill('Film studies')
  await click('Mint')
  await click('Create category')
  await page.getByRole('heading', { name: 'New category', exact: true }).waitFor({ state: 'hidden' })
  await field('Model').fill('Custom Model ABC')
  await field('Labels').fill('ocean')
  await field('Labels').press('Enter')
  await field('Labels').fill('moody')
  await page.locator('input[type=file]').setInputFiles(['samples/lake.jpg', 'samples/tide.mp4'])
  await click('Make tide.mp4 the cover')
  await click('Save prompt')
  await btn('Mixed media').waitFor()
  await page.reload()
  await btn('Mixed media').waitFor()
  assert.match(await first.innerText(), /Custom Model ABC/)
  await click('Mixed media')
  const viewer = page.getByRole('dialog')
  assert.match(await viewer.innerText(), /Film studies/)
  assert.match(await viewer.innerText(), /#ocean/)
  assert.match(await viewer.innerText(), /#moody/)
  const video = page.locator('.stage video')
  await video.evaluate(async (el) => {
    el.muted = true
    await el.play()
  })
  await page.waitForFunction(() => document.querySelector('.stage video')?.currentTime > 0.15)
  await click('lake.jpg')
  await page.waitForFunction(() => document.querySelector('.stage img')?.naturalWidth > 0)
  await click('Edit')
  await click('Remove tide.mp4')
  await page.getByRole('textbox', { name: 'Prompt', exact: true }).fill('Revised text')
  await click('Save changes')
  await first.getByText('Revised text').waitFor()
  await click('Favorite Mixed media')
  await btn('Unfavorite Mixed media').waitFor()
  await page.getByRole('button', { name: /^Film studies/ }).click()
  assert.equal(await page.locator('article').count(), 1)
  await click('ocean')
  await click('List view')
  assert.equal(await page.locator('.list article').count(), 1)
  await page.getByRole('button', { name: /^All prompts/ }).click()
  await click('Filters')
  await field('Filter by model').selectOption('Custom Model ABC')
  await click('Image')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('article').count(), 1)
  await click('Options for Mixed media')
  await click('Move to Trash')
  await btn('Undo').waitFor()
  await click('Trash')
  await click('Restore')
  await btn('Restore').waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: /^All prompts/ }).click()
  await field('Search prompts').fill('Revised text')
  assert.equal(await page.locator('article').count(), 1)
  await click('Grid view')
  await click('Clear search')
  await page.setViewportSize({ width: 375, height: 720 })
  await click('Show navigation')
  await page.getByRole('button', { name: /^Favorites/ }).click()
  assert.equal(await page.locator('article').count(), 4)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
  await click('Show navigation')
  await click('Settings')
  await btn('Remove examples').last().click()
  await btn('Remove examples').last().click()
  await page.getByRole('dialog').last().waitFor({ state: 'hidden' })
  await page.reload()
  await btn('Mixed media').waitFor()
  assert.equal(await page.locator('article').count(), 1)
  assert.deepEqual(errors, [])
  console.log(
    'Passed desktop, mobile, creation, video playback, editing, search, filters, favorites, Trash and starter cleanup.',
  )
} finally {
  await browser?.close()
  server.kill()
  if (server.exitCode === null && !server.signalCode) await once(server, 'exit')
  rmSync(root, { recursive: true, force: true })
}
