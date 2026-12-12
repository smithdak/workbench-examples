import { resolve } from 'node:path'
import { loadAndValidateBlueprint } from '../dist/blueprint/validator.js'

const blueprintDir = resolve(process.cwd(), 'blueprint')
const { validation } = loadAndValidateBlueprint(blueprintDir)

if (!validation.valid) {
  console.error('Blueprint validation FAILED:')
  for (const error of validation.errors) {
    console.error(`  - ${error}`)
  }
  process.exitCode = 1
} else {
  const s = validation.summary
  console.log(
    `Blueprint "${s.name}" (v${s.version}) OK: ${s.channels} channels, ${s.roles} roles, ${s.tracks} tracks, ${s.stages} stages, ${s.gates} gates.`,
  )
}
