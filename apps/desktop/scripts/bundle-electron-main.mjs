#!/usr/bin/env node
// bundle-electron-main.mjs — bundles electron/main.ts and electron/preload.ts
// into self-contained js files in dist/ so the packaged app doesn't need
// node_modules/ or tsx at runtime.
//
// Output:
//   dist/electron-main.mjs    (MJS bundle — entry point for packaged app)
//   dist/electron-preload.js (CJS bundle — loaded via BrowserWindow preload)
//
// `electron` and `node-pty` are external (provided by the runtime / staged
// separately via stage-native-deps).

import { build, context } from 'esbuild'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const distDir = resolve(root, 'dist')

mkdirSync(distDir, { recursive: true })

const mainEntry = resolve(root, 'electron/main.ts')
const mainOut = resolve(distDir, 'electron-main.mjs')

const preloadEntry = resolve(root, 'electron/preload.ts')
const preloadOut = resolve(distDir, 'electron-preload.js')

const external = ['electron', 'node-pty', 'fs']

// 原来的 --dev 保留
const isDev = process.argv.includes('--dev')

// 新增 --watch
const isWatch = process.argv.includes('--watch')

// Production bundles bake packaged=true
// Dev bundles leave env alone
const define = isDev || isWatch
  ? {}
  : {
    'process.env.HERMES_DESKTOP_IS_PACKAGED':
      JSON.stringify(true)
  }


const mainOptions = {
  entryPoints: [mainEntry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: mainOut,
  external,
  banner: {
    js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
  },
  define,
  logLevel: 'info',
}

const preloadOptions = {
  entryPoints: [preloadEntry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: preloadOut,
  external,
  define,
  logLevel: 'info',
}

// ===============================
// 普通模式
// npm run build
// ===============================
if (!isWatch) {
  await build(mainOptions)
  console.log(
    `bundled ${mainOut}${isDev ? ' (dev)' : ''}`
  )

  await build(preloadOptions)

  console.log(
    `bundled ${preloadOut}${isDev ? ' (dev)' : ''}`
  )
  process.exit(0)
}

// ===============================
// Watch 模式
// node xxx --dev --watch
// ===============================

console.log('watching electron main/preload...')

const mainCtx = await context(mainOptions)

const preloadCtx = await context(preloadOptions)

await mainCtx.watch()

await preloadCtx.watch()

console.log(`watching ${mainOut}`)
console.log(`watching ${preloadOut}`)

let electronProcess;
function startElectron() {
  electronProcess = spawn(
    'npm.cmd', ["run", 'electron'], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      HERMES_DESKTOP_IS_DEV: isDev ? 'true' : 'false',
    },
  })
}

process.on('exit', () => {
  electronProcess?.kill()
})

startElectron()