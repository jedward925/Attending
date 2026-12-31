import { build } from 'esbuild'
import { cpSync } from 'node:fs'
const base = { bundle: true, platform: 'node', format: 'cjs', external: ['electron'], target: 'node24', logLevel: 'warning', minify: false }
cpSync('chrome', 'dist/chrome', { recursive: true })
cpSync('node_modules/@mozilla/readability/Readability.js', 'dist/chrome/readability.js')
await Promise.all([
  build({ ...base, entryPoints: ['electron/main.ts'], outfile: 'dist/main.cjs' }),
  build({ ...base, entryPoints: ['electron/preload.ts'], outfile: 'dist/preload.cjs' }),
])
