import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// The Node installation is shared with Vitest. Extract only the Electron addon into this app.
if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('需要 Windows x64')
mkdirSync('node_modules/.cache', { recursive: true })
mkdirSync('dist', { recursive: true })
function download(repo, version, name, sha256) {
  const cache = resolve('node_modules/.cache', name)
  const verified = () => existsSync(cache) && createHash('sha256').update(readFileSync(cache)).digest('hex') === sha256
  if (!verified()) {
    execFileSync('curl.exe', ['-fsSL', '--retry', '3', '--max-time', '180', '-o', cache,
      'https://github.com/' + repo + '/releases/download/v' + version + '/' + name], { windowsHide: true })
    if (!verified()) throw new Error(name + ' 校验未通过')
  }
  return cache
}
const electron = resolve('node_modules/electron')
if (!existsSync(electron + '/dist/electron.exe') || !existsSync(electron + '/path.txt')) {
  const { version } = JSON.parse(readFileSync(electron + '/package.json'))
  const name = 'electron-v' + version + '-win32-x64.zip'
  const zip = download('electron/electron', version, name, JSON.parse(readFileSync(electron + '/checksums.json'))[name])
  mkdirSync(electron + '/dist', { recursive: true })
  execFileSync('tar.exe', ['-xf', zip, '-C', electron + '/dist'], { windowsHide: true })
  writeFileSync(electron + '/path.txt', 'electron.exe')
}
const cache = download('WiseLibs/better-sqlite3', '12.11.1', 'better-sqlite3-v12.11.1-electron-v146-win32-x64.tar.gz',
  '3e9938391e2e496858f8ed55f8390180d1e08f0803c5447bbe0293f482a0f489')
execFileSync('tar.exe', ['-xf', cache, '-C', 'dist', '--strip-components', '2', 'build/Release/better_sqlite3.node'],
  { windowsHide: true })

const common = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron', 'koffi', 'exceljs'] }
await build({
  ...common, entryPoints: ['src/main/index.ts'], outfile: 'dist/main.cjs',
  plugins: [{
    name: 'desktop-sqlite',
    setup(builder) {
      builder.onResolve({ filter: /^better-sqlite3$/ }, ({ namespace }) => namespace === 'sqlite'
        ? { path: 'better-sqlite3', external: true } : { path: 'binding', namespace: 'sqlite' })
      builder.onLoad({ filter: /.*/, namespace: 'sqlite' }, () => ({
        contents: `const SQLite = require('better-sqlite3')
          module.exports = class extends SQLite {
            constructor(filename, options) {
              super(filename, { ...options, nativeBinding: require('node:path').join(__dirname, 'better_sqlite3.node') })
            }
          }`,
      }))
    },
  }],
})
await build({ ...common, entryPoints: ['src/preload.ts'], outfile: 'dist/preload.cjs' })
