import puppeteer from 'puppeteer-core'
import fs from 'node:fs/promises'

const outDir = '/opt/cursor/artifacts'
await fs.mkdir(outDir, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--window-size=1440,900'],
})

const page = await browser.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})

async function box(selector) {
  return page.$eval(selector, (el) => {
    const rect = el.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom, right: rect.right }
  })
}

function overlaps(a, b) {
  return a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y
}

async function stroke(selector, x0, y0, x1, y1) {
  const target = await box(selector)
  await page.mouse.move(target.x + x0, target.y + y0)
  await page.mouse.down()
  await page.mouse.move(target.x + x1, target.y + y1, { steps: 12 })
  await page.mouse.up()
}

await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle0', timeout: 30000 })
await page.waitForSelector('[data-ready="yes"]', { timeout: 20000 })
await page.waitForSelector('[data-sounds="ready"]', { timeout: 20000 })

const fontReady = await page.evaluate(async () => {
  await document.fonts.load('140px Bangers')
  await document.fonts.load('140px "Luckiest Guy"')
  await document.fonts.load('140px Fredoka')
  await document.fonts.load('140px "Comic Neue"')
  await document.fonts.load('140px "Permanent Marker"')
  return ['Bangers', 'Luckiest Guy', 'Fredoka', 'Comic Neue', 'Permanent Marker'].map((family) => [
    family,
    document.fonts.check(`140px "${family}"`),
  ])
})

await page.click('[data-testid="color-red"]')
await page.click('[data-testid="size-16"]')
await stroke('[data-testid="canvas"]', 80, 200, 420, 260)
await page.click('[data-testid="layer-Foreground"] input.layer-name')
await page.click('[data-testid="color-blue"]')
await stroke('[data-testid="canvas"]', 500, 140, 700, 320)
await page.click('[data-testid="tool-text"]')
const paper = await box('[data-testid="canvas"]')
await page.mouse.click(paper.x + paper.width * 0.45, paper.y + paper.height * 0.55)
await page.waitForSelector('[data-testid="text-input"]', { timeout: 5000 })
await page.click('[data-testid="text-input"]', { clickCount: 3 })
await page.type('[data-testid="text-input"]', 'Wow!')
await page.click('[data-testid="hold-2"]')
await page.click('[data-testid="sound-boing"]')
await page.click('[data-testid="add-sfx"]')
await page.hover('[data-testid="tool-pencil"]')
await page.waitForSelector('[data-testid="tooltip"]', { timeout: 3000 })
await page.waitForFunction(() => (document.querySelector('[data-testid="save-status"]')?.textContent || '').includes('Saved'), { timeout: 8000 })

const desktop = {
  paper: await box('[data-testid="paper"]'),
  tools: await box('[data-testid="tools"]'),
  layers: await box('[data-testid="layers"]'),
  timeline: await box('[data-testid="timeline"]'),
  tooltip: await page.$eval('[data-testid="tooltip"]', (el) => el.innerText),
  frame: await page.$eval('[data-testid="frame-0"]', (el) => el.innerText),
  clips: await page.$$eval('[data-testid="clip"]', (nodes) => nodes.length),
  layersText: await page.$eval('[data-testid="layers"]', (el) => el.innerText),
  layerNames: await page.$$eval('.layer-name', (nodes) => nodes.map((node) => node.value)),
}
desktop.toolsOverlap = overlaps(desktop.tools, desktop.paper)
desktop.layersOverlap = overlaps(desktop.layers, desktop.paper)
desktop.timelineOverlap = overlaps(desktop.timeline, desktop.paper)

await page.screenshot({ path: `${outDir}/v2-desk-desktop.png` })

await page.click('[data-testid="focus"]')
await page.waitForSelector('[data-testid="exit-focus"]')
await new Promise((resolve) => setTimeout(resolve, 200))
const focusPaper = await box('[data-testid="paper"]')
await page.screenshot({ path: `${outDir}/v2-focus-mode.png` })

await page.setViewport({ width: 1024, height: 768, deviceScaleFactor: 1 })
await page.reload({ waitUntil: 'networkidle0' })
await page.waitForSelector('[data-ready="yes"]', { timeout: 20000 })
await page.click('[data-testid="color-green"]')
await stroke('[data-testid="canvas"]', 40, 80, 220, 160)
const ipad = {
  paper: await box('[data-testid="paper"]'),
  tools: await box('[data-testid="tools"]'),
  timeline: await box('[data-testid="timeline"]'),
  viewport: await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight })),
}
ipad.toolsOverlap = overlaps(ipad.tools, ipad.paper)
ipad.timelineOverlap = overlaps(ipad.timeline, ipad.paper)
await page.screenshot({ path: `${outDir}/v2-ipad.png` })

console.log(JSON.stringify({ fontReady, desktop, focusPaper, ipad, errors }, null, 2))

const problems = []
if (desktop.paper.height < 360) problems.push(`desktop paper too short: ${desktop.paper.height}`)
if (desktop.toolsOverlap || desktop.layersOverlap || desktop.timelineOverlap) problems.push('desktop panels overlap the paper')
if (!desktop.tooltip.includes('Pencil')) problems.push(`tooltip missing: ${desktop.tooltip}`)
if (!desktop.frame.includes('×')) problems.push(`frame hold missing: ${desktop.frame}`)
if (desktop.clips < 1) problems.push('sound clip missing')
if (!desktop.layerNames.includes('Background') || !desktop.layerNames.includes('Midground') || !desktop.layerNames.includes('Foreground')) {
  problems.push(`layers missing: ${desktop.layerNames.join(', ')}`)
}
if (focusPaper.height < 500) problems.push(`focus paper too short: ${focusPaper.height}`)
if (ipad.toolsOverlap || ipad.timelineOverlap) problems.push('ipad panels overlap the paper')
if (ipad.paper.height < 180) problems.push(`ipad paper too short: ${ipad.paper.height}`)
if (fontReady.some((row) => !row[1])) problems.push(`fonts not ready: ${JSON.stringify(fontReady)}`)
if (errors.length) problems.push(`page errors: ${errors.join(' | ')}`)

await browser.close()
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('v2 browser checks passed')
