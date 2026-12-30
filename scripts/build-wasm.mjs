import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const localBlood = join(homedir(), '.blood', 'bin', 'blood')
const blood = process.env.BLOOD || (existsSync(localBlood) ? localBlood : 'blood')
const root = fileURLToPath(new URL('../', import.meta.url))
const run = (...args) => execFileSync(blood, args, { cwd: join(root, 'physics'), stdio: 'inherit' })
const output = join(root, '.artifacts', 'flight.wasm')
mkdirSync(join(root, '.artifacts'), { recursive: true })
run('--version')
run('test')
run('check')
run('lint')
run('build', 'flight.sample', '--release', '--target', 'wasm32-unknown', '--emit', 'cdylib', '-o', output)
const bytes = readFileSync(output)
const { instance } = await WebAssembly.instantiate(bytes)
if (typeof instance.exports.sample !== 'function') throw new Error('Missing Blood flight export')
writeFileSync(join(root, 'src', 'flight.wasm'), bytes)
