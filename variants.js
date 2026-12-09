const path = require('node:path')

function loadAddon() {
  const candidates = [
    path.join(__dirname, 'addon', 'build', 'Release', 'dorsal_panel.node'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'addon', 'build', 'Release', 'dorsal_panel.node')
  ]
  for (const candidate of candidates) {
    try {
      return require(candidate)
    } catch {
      continue
    }
  }
  throw new Error('dorsal_panel.node not found')
}

const variants = {
  electron: {
    options: { type: 'panel' },
    apply(win) {
      win.setAlwaysOnTop(true, 'screen-saver')
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    },
    info() {
      return null
    },
    release(win) {
      win.blur()
    }
  },
  akiflow: {
    options: {},
    apply(win) {
      const panel = require('@akiflow/electron-panel-window')
      panel.makePanel(win)
      win.setAlwaysOnTop(true, 'screen-saver')
    },
    info(win) {
      return require('@akiflow/electron-panel-window').getWindowInfo(win)
    },
    release(win) {
      win.blur()
    }
  },
  addon: {
    options: {},
    apply(win) {
      const addon = loadAddon()
      win.setAlwaysOnTop(true, 'screen-saver')
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
      addon.makeNonActivating(win.getNativeWindowHandle())
    },
    info(win) {
      return loadAddon().info(win.getNativeWindowHandle())
    },
    release(win) {
      loadAddon().resignKey(win.getNativeWindowHandle())
    }
  }
}

module.exports = { variants, loadAddon }
