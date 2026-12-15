import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

const windows = process.argv[2] === 'windows'
const target = resolve('../../scratch/web')
mkdirSync(target, { recursive: true })
const stage = mkdtempSync(join(target, windows ? 'portable-' : 'server-'))
const app = windows ? join(stage, 'resources/app') : stage
const copy = (src, dest) => cpSync(src, join(app, dest), { recursive: true, dereference: true })
const bundle = (entry, out) => build({ entryPoints: [entry], outfile: join(app, out),
  bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['better-sqlite3', 'exceljs'] })

// Only ship the application and the runtime dependencies used outside the Electron bundle.
const root = createRequire(import.meta.url)
const sqlite = realpathSync('node_modules/better-sqlite3')
for (const file of ['lib', 'package.json', 'LICENSE']) copy(join(sqlite, file), 'node_modules/better-sqlite3/' + file)
await bundle(root.resolve('exceljs'), 'node_modules/exceljs/index.js')
copy('node_modules/exceljs/LICENSE', 'node_modules/exceljs/LICENSE')
if (windows) {
  cpSync('node_modules/electron/dist', stage, { recursive: true,
    filter: path => basename(path) !== 'default_app.asar' })
  renameSync(join(stage, 'electron.exe'), join(stage, 'PersonalAssistant.exe'))
  const { name, version, productName, main } = JSON.parse(readFileSync('package.json', 'utf8'))
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name, version, productName, main }))
  for (const file of ['main.cjs', 'preload.cjs', 'better_sqlite3.node', 'ui']) copy('dist/' + file, 'dist/' + file)
  const koffi = realpathSync('node_modules/koffi')
  for (const file of ['index.cjs', 'src/koffi/index.cjs', 'src/koffi/src/static.cjs', 'src/koffi/src/trampolines.cjs',
    'package.json', 'LICENSE.txt']) copy(join(koffi,file), 'node_modules/koffi/' + file)
  copy(join(dirname(koffi), '@koromix/koffi-win32-x64'), 'node_modules/@koromix/koffi-win32-x64')
  execFileSync('tar.exe', ['-a', '-cf', join(target,'personal-assistant-windows.zip'), '-C', stage, '.'])
} else {
  // Node 24, Linux x64. This binding must never replace the Windows or Electron binaries.
  const filename = 'better-sqlite3-v12.11.1-node-v137-linux-x64.tar.gz'
  const addon = join(target, 'sqlite-linux.tar.gz')
  if (!existsSync(addon)) execFileSync('curl.exe', ['-fsSL', '--retry', '2', '-o', addon,
    'https://github.com/WiseLibs/better-sqlite3/releases/download/v12.11.1/' + filename])
  if (createHash('sha256').update(readFileSync(addon)).digest('hex') !==
      '99c43785639d5d3690c396ba245ee680ac8b469a46b19233a3546f0eb7f8e312') throw new Error('SQLite 校验失败')
  execFileSync('tar.exe', ['-xf', addon, '-C', join(app,'node_modules/better-sqlite3'), 'build/Release/better_sqlite3.node'])
  const bindings = createRequire(join(sqlite, 'package.json')).resolve('bindings')
  await bundle(bindings, 'node_modules/bindings/index.js')
  await bundle('src/web/server.ts', 'server.cjs')
  copy('dist/web', 'ui')
  execFileSync('tar.exe', ['-czf', join(target,'server.tar.gz'), '-C', stage, '.'])
}
console.log(stage)
