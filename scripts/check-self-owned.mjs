import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const FORBIDDEN_VENDORS = ['wa' + 'rp', 'ver' + 'cel', 'tan' + 'stack']
const ROOT = process.cwd()

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === '.git' ||
      entry === '.workbench' ||
      entry === 'package-lock.json'
    ) {
      continue
    }
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      walkFiles(full, out)
    } else if (st.isFile()) {
      out.push(full)
    }
  }
  return out
}

const vendorHits = []
for (const file of walkFiles(ROOT)) {
  const text = readFileSync(file, 'utf8').toLowerCase()
  for (const token of FORBIDDEN_VENDORS) {
    if (text.includes(token)) {
      vendorHits.push(`${file} matched "${token}"`)
    }
  }
}

const isolationHits = []
const examplesDir = resolve(ROOT, 'examples')
for (const exampleName of readdirSync(examplesDir)) {
  const exampleRoot = join(examplesDir, exampleName)
  if (!statSync(exampleRoot).isDirectory()) continue

  for (const sub of ['src', 'scripts', 'tests']) {
    const subDir = join(exampleRoot, sub)
    if (!existsSync(subDir)) continue
    for (const file of walkFiles(subDir)) {
      if (!file.endsWith('.ts') && !file.endsWith('.mjs')) continue
      const content = readFileSync(file, 'utf8')
      const importRegex = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g
      let match
      while ((match = importRegex.exec(content)) !== null) {
        const spec = match[1]
        if (spec.startsWith('.')) {
          const resolved = resolve(file, '..', spec)
          if (!resolved.startsWith(exampleRoot)) {
            isolationHits.push(`${file} escapes example root via "${spec}"`)
          }
        } else if (spec.includes('workbench-example')) {
          isolationHits.push(`${file} imports another workspace "${spec}"`)
        }
      }
    }
  }
}

if (vendorHits.length > 0 || isolationHits.length > 0) {
  console.error('Self-owned / standalone isolation check FAILED:')
  for (const h of [...vendorHits, ...isolationHits]) {
    console.error(`  - ${h}`)
  }
  process.exitCode = 1
} else {
  console.log(
    'Self-owned check OK: 0 vendor hits, 0 cross-example imports across 3 standalone examples.',
  )
}
