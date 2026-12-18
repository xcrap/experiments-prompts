import { chromium, webkit } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'

// Exercise the browser gate without a real Google account or production data.
// The signed token exchange and session authorization are covered in auth.test.ts.
async function checkSignIn(browser, url) {
  const context = await browser.newContext({ viewport: { width: 976, height: 922 } })
  context.setDefaultTimeout(5000)
  let signedIn = false
  let reads = 0
  let expired = false
  await context.route('**/api/session', (route) =>
    route.fulfill({
      json: { required: true, authenticated: signedIn, email: signedIn ? 'owner@example.test' : null },
    }),
  )
  await context.route('**/api/library', (route) => {
    reads++
    return expired ? route.fulfill({ status: 401, json: { error: 'Sign in required.' } }) : route.continue()
  })
  await context.route('**/auth/logout', (route) => {
    const request = route.request()
    signedIn = request.method() !== 'POST' || request.headers()['x-promptdeck'] !== '1'
    return route.fulfill({ status: signedIn ? 403 : 200, json: { ok: !signedIn } })
  })
  const page = await context.newPage()
  const login = page.getByRole('link', { name: 'Sign in with Google' })
  await page.goto(url)
  assert.equal(await login.getAttribute('href'), '/auth/google')
  await page.goto(new URL('/?auth=denied', url).href)
  assert.match(await page.getByRole('alert').innerText(), /no access/)
  assert.equal(reads, 0)
  signedIn = true
  const other = await context.newPage()
  await Promise.all([page.goto(url), other.goto(url)])
  await other.locator('.blank-library').waitFor()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByText('owner@example.test').waitFor()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await login.waitFor()
  await other.getByRole('link', { name: 'Sign in with Google' }).waitFor()
  assert.equal(signedIn, false)
  assert.equal(await other.locator('.app').count(), 0)
  signedIn = true
  expired = true
  await page.reload()
  await login.waitFor()
  assert.match(await page.getByRole('alert').innerText(), /expired/)
  await context.close()
}

async function checkConnections(dial) {
  for (const kind of ['Text', 'Image', 'Video']) {
    const option = dial.getByRole('button', { name: kind + ' prompt', exact: true })
    await option.hover()
    await dial.getByRole('button', { name: 'Create ' + kind.toLowerCase() + ' prompt' }).waitFor()
    const links = dial.locator('.connection:visible path')
    assert.equal(await links.count(), 1)
    const result = await links.evaluate(async (line) => {
      await Promise.allSettled(document.getAnimations().map((a) => a.finished))
      const dial = line.closest('.mechanism')
      const edge = dial.querySelector('.selector path:last-child')
      const button = dial.querySelector('.target[data-active=true]').getBoundingClientRect()
      const compact = line.closest('svg').classList.contains('compact')
      const at = (path, t) => path.getPointAtLength(path.getTotalLength() * t).matrixTransform(path.getScreenCTM())
      const rim = at(edge, 0.5)
      const start = at(line, 0)
      const end = at(line, 1)
      return {
        start: Math.hypot(start.x - rim.x, start.y - rim.y),
        end: compact
          ? Math.hypot(end.x - button.left - button.width / 2, end.y - button.top)
          : Math.hypot(end.x - button.left, end.y - button.top - button.height / 2),
      }
    })
    // The line overlaps each edge by up to one SVG unit to prevent a hairline gap.
    assert.ok(result.start < 1.5 && result.end < 1.5, kind + ' connector ' + JSON.stringify(result))
  }
}

const root = mkdtempSync(join(tmpdir(), 'promptdeck-browser-'))
const compiled = process.env.TEST_BUILD === '1'
const safari = process.env.BROWSER === 'webkit'
const server = spawn('bun', [compiled ? 'index.js' : 'server/index.ts'], {
  cwd: compiled ? 'dist' : '.',
  env: { ...process.env, DATA_DIR: root, PORT: '0' },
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
  await checkSignIn(browser, url)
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
  const notesField = page.getByRole('textbox', { name: 'Notes', exact: true })
  const first = page.locator('article').first()
  await page.goto(url)
  await page.getByText('Create your first prompt').waitFor()
  assert.equal(await page.locator('article').count(), 0)
  assert.equal(await page.locator('.category-row').count(), 0)
  const selectedKind = () => page.locator('dialog .kinds button[aria-pressed=true]').innerText()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal(await selectedKind(), 'Image')
  await page.keyboard.press('Escape')
  await click('Video')
  await click('New prompt')
  assert.equal(await selectedKind(), 'Video')
  await page.keyboard.press('Escape')
  await click('All')
  await page.setViewportSize({ width: 976, height: 922 })
  await checkConnections(page.locator('.blank-library'))
  await page.setViewportSize({ width: 390, height: 844 })
  await checkConnections(page.locator('.blank-library'))
  await click('Choose prompt type')
  await checkConnections(page.locator('.dial-picker'))
  assert.equal(await page.locator('.dial-picker').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await page.keyboard.press('ArrowLeft')
  await page.locator('.dial-picker .cap').click()
  assert.equal(await selectedKind(), 'Image')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1366, height: 840 })
  await page.getByRole('button', { name: 'New text prompt', exact: true }).hover()
  const cap = await btn('Create text prompt').boundingBox()
  await page.mouse.move(cap.x + cap.width / 2, cap.y + cap.height / 2)
  await page.mouse.down()
  await page.mouse.move(cap.x + cap.width / 2, cap.y + cap.height / 2 + 27, { steps: 5 })
  await page.mouse.up()
  await btn('Create image prompt').waitFor()
  await click('Image prompt')
  assert.equal(await selectedKind(), 'Image')
  await field('Title').fill('Mixed media')
  await field('Prompt').fill('Track an arc over the water.')
  const notes = 'Use the second take.\n  Keep the original framing.'
  await notesField.fill(notes)
  await field('Category').selectOption('new')
  await field('Name').fill('Film studies')
  await click('Mint')
  await click('Create category')
  await page.getByRole('heading', { name: 'New category', exact: true }).waitFor({ state: 'hidden' })
  await field('Model').fill('Custom Model ABC')
  await field('Labels').fill('ocean')
  await field('Labels').press('Enter')
  await field('Labels').fill('moody')
  await page.locator('input[type=file]').setInputFiles(['tests/fixtures/frame.jpg', 'tests/fixtures/clip.mp4'])
  await click('Make clip.mp4 the cover')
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
  assert.equal(await viewer.locator('.prompt-notes p').textContent(), notes)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => {
          window.copiedText = value
        },
      },
    })
  })
  await viewer.getByRole('button', { name: 'Copy prompt' }).click()
  assert.equal(await page.evaluate(() => window.copiedText), 'Track an arc over the water.')
  const video = page.locator('.stage video')
  await video.evaluate(async (el) => {
    el.muted = true
    await el.play()
  })
  await page.waitForFunction(() => document.querySelector('.stage video')?.currentTime > 0.15)
  await click('frame.jpg')
  await page.waitForFunction(() => document.querySelector('.stage img')?.naturalWidth > 0)
  await click('Edit')
  assert.equal(await notesField.inputValue(), notes)
  await notesField.fill('Use a soft vignette.')
  await click('Remove clip.mp4')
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
  for (const type of ['Text', 'Video']) {
    await click(type)
    assert.equal(await page.locator('article').count(), 0)
    await click('New prompt')
    assert.equal(await selectedKind(), type)
    await field('Title').fill(type + ' entry')
    await field('Prompt').fill('Content for ' + type)
    await click('Save prompt')
    await btn(type + ' entry').waitFor()
  }
  await click('All')
  assert.equal(await page.locator('article').count(), 3)
  await field('Search prompts').fill('VIGNETTE')
  assert.equal(await page.locator('article').count(), 1)
  await click('Mixed media')
  assert.equal(await viewer.locator('.prompt-notes p').innerText(), 'Use a soft vignette.')
  await page.keyboard.press('Escape')
  await click('Clear search')
  await click('Choose prompt type')
  await checkConnections(page.locator('.dial-picker'))
  await click('Video prompt')
  assert.equal(await selectedKind(), 'Video')
  await page.keyboard.press('Escape')
  await click('Text')
  assert.equal(await page.locator('article').count(), 1)
  await btn('Text entry').waitFor()
  await click('Image')
  await btn('Mixed media').waitFor()
  await click('Filters')
  await field('Filter by model').selectOption('Custom Model ABC')
  await page.keyboard.press('Escape')
  await click('Video')
  assert.equal(await page.locator('article').count(), 0)
  await click('Image')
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
  await click('Video')
  await btn('Video entry').waitFor()
  await click('Video entry')
  assert.equal(await viewer.locator('.prompt-notes').count(), 0)
  await click('Edit')
  await notesField.fill('Color grade first.')
  await click('Save changes')
  await page.locator('.editor').waitFor({ state: 'hidden' })
  await click('Video entry')
  assert.equal(await viewer.locator('.prompt-notes p').innerText(), 'Color grade first.')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('article').count(), 1)
  await click('Show navigation')
  await page.getByRole('button', { name: /^Favorites/ }).click()
  assert.equal(await page.locator('article').count(), 1)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
  await click('Show navigation')
  await click('Settings')
  await page.getByText('Keyboard shortcuts').waitFor()
  await page.keyboard.press('Escape')
  await page.reload()
  await btn('Mixed media').waitFor()
  assert.equal(await page.locator('article').count(), 3)
  assert.deepEqual(errors, [])
  console.log(
    'Passed sign in, sign out, empty launch, dial, type filters, creation, playback, editing, notes, copying, search, categories, labels, favorites, Trash and mobile checks.',
  )
} finally {
  await browser?.close()
  server.kill()
  if (server.exitCode === null && !server.signalCode) await once(server, 'exit')
  rmSync(root, { recursive: true, force: true })
}
