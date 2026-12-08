import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const url = 'http://127.0.0.1:5174/'
const targets = await (await fetch('http://127.0.0.1:9332/json/list')).json()
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }))
let id = 0
const requests = new Map()
ws.addEventListener('message', ({data}) => {
  const response = JSON.parse(data)
  const request = requests.get(response.id)
  if (!request) return
  requests.delete(response.id)
  if (response.error) request.reject(response.error)
  else request.resolve(response.result)
})
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    requests.set(++id, {resolve, reject})
    ws.send(JSON.stringify({id, method, params}))
  })
}
async function evaluate(expression) {
  const result = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true})
  if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
async function waitFor(expression) {
  for (let retries = 0; retries < 65; retries++) {
    try { if (await evaluate(expression)) return } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw Error('Timed out: ' + expression)
}
async function capture(label) {
  await evaluate('document.fonts.ready.then(() => true)')
  const result = await call('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false})
  await writeFile('.impeccable/review/' + label + '.png', Buffer.from(result.data, 'base64'))
}
try {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 800]]) {
    await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: width < 500})
    for (const theme of ['light', 'dark']) {
      await call('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: theme}]})
      await call('Page.navigate', {url: url + '#today'})
      await waitFor('document.querySelectorAll(".day").length === 28')
      await waitFor('document.documentElement.dataset.theme === ' + JSON.stringify(theme))
      assert(await evaluate('document.documentElement.scrollWidth === innerWidth'))
      if (width !== 320) await capture(theme + '-today-' + width)
      await evaluate('document.querySelector(".rail nav a:nth-child(2)").click()')
      await waitFor('document.querySelector("h1").textContent === "Habits"')
      assert(await evaluate('document.documentElement.scrollWidth === innerWidth'))
      if (width !== 320) await capture(theme + '-habits-' + width)
    }
  }
  await evaluate('document.querySelector(".heading-actions .primary").click()')
  await waitFor('document.activeElement.id === "habit-name"')
  await evaluate('document.querySelector(".rail nav a").click()')
  await waitFor('document.querySelectorAll(".day").length === 28')
  await evaluate('document.querySelectorAll(".log")[1].click()')
  await waitFor('document.querySelector(".notice").textContent.includes("Entry saved") && !document.querySelector(".notice button").disabled')
  assert(await evaluate('document.querySelectorAll(".habit-count strong")[1].textContent === "4"'))
  await evaluate('document.querySelector(".notice button").click()')
  await waitFor('document.querySelectorAll(".habit-count strong")[1].textContent === "3"')
  await evaluate('document.querySelector(".day").click()')
  assert(await evaluate('document.querySelector(".day").getAttribute("aria-pressed") === "true"'))
  await evaluate('document.querySelector(".theme").click()')
  await waitFor('document.documentElement.dataset.theme === "light"')
  await call('Page.reload')
  await waitFor('document.documentElement.dataset.theme === "light" && document.querySelectorAll(".day").length === 28')
  console.log('Both themes and pages rendered at 1440, 390, and 320 px without horizontal overflow. New habit focus, entry logging, Undo, day selection, and theme persistence passed.')
} finally {
  ws.close()
}

