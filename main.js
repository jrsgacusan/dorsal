const { app, BrowserWindow, ipcMain, screen } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { variants, loadAddon } = require('./variants')

const variantName = process.env.DORSAL_VARIANT || 'addon'
const variant = variants[variantName]
const port = Number(process.env.DORSAL_PORT || 47821)
const logFile = process.env.DORSAL_LOG || path.join(app.getPath('temp'), 'dorsal-spike.jsonl')
const withPill = process.env.DORSAL_PILL !== '0'
const withPanel = process.env.DORSAL_PANEL !== '0'

const events = []
let panel = null
const pills = new Map()

function log(kind, data) {
  const entry = { at: Date.now(), kind, ...data }
  events.push(entry)
  fs.appendFileSync(logFile, JSON.stringify(entry) + '\n')
}

const webPreferences = {
  preload: undefined,
  contextIsolation: false,
  nodeIntegration: true,
  backgroundThrottling: false
}

function createPanel() {
  const area = screen.getPrimaryDisplay().workArea
  panel = new BrowserWindow({
    ...variant.options,
    width: 380,
    height: 220,
    x: area.x + area.width - 400,
    y: area.y + 40,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: true,
    show: false,
    skipTaskbar: true,
    webPreferences
  })
  variant.apply(panel)
  panel.loadFile(path.join(__dirname, 'panel.html'))
  panel.once('ready-to-show', () => {
    panel.showInactive()
    log('panel-shown', { info: safeInfo(panel) })
  })
  panel.on('focus', () => log('panel-focus', {}))
  panel.on('blur', () => log('panel-blur', {}))
}

function pillBounds(display) {
  const width = 220
  const height = 32
  return {
    x: Math.round(display.bounds.x + (display.bounds.width - width) / 2),
    y: display.bounds.y,
    width,
    height
  }
}

function createPill(display) {
  const win = new BrowserWindow({
    ...pillBounds(display),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    skipTaskbar: true,
    enableLargerThanScreen: true,
    webPreferences
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  win.setIgnoreMouseEvents(false)
  win.loadFile(path.join(__dirname, 'pill.html'), { query: { display: String(display.id) } })
  win.once('ready-to-show', () => {
    win.setBounds(pillBounds(display))
    win.showInactive()
  })
  pills.set(display.id, win)
}

function syncPills(reason) {
  const displays = screen.getAllDisplays()
  const ids = new Set(displays.map((d) => d.id))
  for (const [id, win] of pills) {
    if (!ids.has(id)) {
      win.destroy()
      pills.delete(id)
    }
  }
  for (const display of displays) {
    const existing = pills.get(display.id)
    if (existing) existing.setBounds(pillBounds(display))
    else createPill(display)
  }
  log('pills-synced', { reason, displays: displays.map((d) => ({ id: d.id, bounds: d.bounds, workArea: d.workArea, internal: d.internal })) })
}

function safeInfo(win) {
  try {
    return variant.info(win)
  } catch (error) {
    return { error: String(error) }
  }
}

function state() {
  let addonInfo = null
  try {
    addonInfo = panel ? loadAddon().info(panel.getNativeWindowHandle()) : null
  } catch (error) {
    addonInfo = { error: String(error) }
  }
  return {
    pid: process.pid,
    variant: variantName,
    electron: process.versions.electron,
    panel: panel && { bounds: panel.getBounds(), focused: panel.isFocused(), visible: panel.isVisible(), info: safeInfo(panel), native: addonInfo },
    pills: [...pills.entries()].map(([id, win]) => ({ display: id, bounds: win.getBounds(), visible: win.isVisible() })),
    displays: screen.getAllDisplays().map((d) => ({ id: d.id, bounds: d.bounds, workArea: d.workArea, internal: d.internal })),
    metrics: app.getAppMetrics().map((m) => ({ pid: m.pid, type: m.type, workingSetKB: m.memory.workingSetSize, cpu: m.cpu.percentCPUUsage })),
    events: events.slice(-40)
  }
}

function serve() {
  http
    .createServer((req, res) => {
      if (req.url === '/state') {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(state()))
        return
      }
      if (req.url === '/rects') {
        const script = "Object.fromEntries(['hit','reply'].map((id)=>{const r=document.getElementById(id).getBoundingClientRect();return [id,{x:r.x+r.width/2,y:r.y+r.height/2}]}))"
        panel.webContents.executeJavaScript(script).then((rects) => {
          const origin = panel.getContentBounds()
          const out = Object.fromEntries(Object.entries(rects).map(([id, p]) => [id, { x: Math.round(origin.x + p.x), y: Math.round(origin.y + p.y) }]))
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(out))
        })
        return
      }
      if (req.url === '/quit') {
        res.end('bye')
        setTimeout(() => app.exit(0), 50)
        return
      }
      res.statusCode = 404
      res.end()
    })
    .listen(port, '127.0.0.1')
}

function pollOrca() {
  const { spawn } = require('node:child_process')
  const orca = process.env.DORSAL_ORCA || '/Applications/Orca.app/Contents/Resources/bin/orca'
  const started = Date.now()
  const child = spawn('/usr/bin/time', ['-l', orca, 'worktree', 'ps', '--agent-wait', '--json'])
  let bytes = 0
  let stderr = ''
  child.stdout.on('data', (chunk) => {
    bytes += chunk.length
  })
  child.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  child.on('close', (code) => {
    const times = stderr.match(/([\d.]+) real\s+([\d.]+) user\s+([\d.]+) sys/)
    const rss = stderr.match(/(\d+)\s+maximum resident set size/)
    log('poll', {
      code,
      ms: Date.now() - started,
      bytes,
      user: times ? Number(times[2]) : null,
      sys: times ? Number(times[3]) : null,
      maxRssMB: rss ? Math.round(Number(rss[1]) / 1048576) : null,
      app: app.getAppMetrics().reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0)
    })
  })
}

ipcMain.on('typed', (_event, value) => log('typed', { value }))
ipcMain.on('sent', (_event, value) => {
  log('sent', { value, before: safeInfo(panel) })
  variant.release(panel)
  setTimeout(() => log('released', { after: safeInfo(panel), focused: panel.isFocused() }), 150)
})

app.dock?.hide()
app.whenReady().then(() => {
  fs.writeFileSync(logFile, '')
  log('start', { variant: variantName, electron: process.versions.electron, packaged: app.isPackaged })
  if (withPanel) createPanel()
  if (withPill) {
    syncPills('start')
    screen.on('display-added', () => syncPills('display-added'))
    screen.on('display-removed', () => syncPills('display-removed'))
    screen.on('display-metrics-changed', () => syncPills('display-metrics-changed'))
  }
  serve()
  if (process.env.DORSAL_POLL === '1') setInterval(pollOrca, 5000)
})

app.on('window-all-closed', () => {})
