// Verifies web/test-data/fake-data.json against itself and demo.asm.
// Run:  node web/test-data/verify-fake-data.mjs
// Exit code 0 = all checks pass, 1 = at least one failure.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const dir = dirname(fileURLToPath(import.meta.url))
const data = JSON.parse(readFileSync(join(dir, 'fake-data.json'), 'utf8'))
const demoAsm = readFileSync(join(dir, 'demo.asm'), 'utf8')

let failures = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}
const hexToInt = (h) => parseInt(h, 16) >>> 0
const intToHex = (n) => '0x' + (n >>> 0).toString(16).padStart(8, '0')

// 1) demo.asm is exactly the main.asm stored in the JSON
check('demo.asm matches projectFiles["main.asm"]', demoAsm === data.projectFiles['main.asm'])

// 2) Initial registers: everything zero except $sp and PC
const initOk = Object.entries(data.initialRegisters).every(([k, v]) =>
  k === '$sp' ? v === '0x7fffeffc' : k === 'PC' ? v === '0x00400000' : v === '0x00000000')
check('initialRegisters: only $sp=0x7fffeffc and PC=0x00400000 are non-zero', initOk)

// 3) Initial memory decodes to the demo string
const decoded = data.initialMemory
  .flatMap((r) => r.bytes.map((b) => hexToInt(b)))
  .map((b) => String.fromCharCode(b))
  .join('')
check('initialMemory decodes to "Hello from Moth!\\n"', decoded.startsWith('Hello from Moth!\n'), JSON.stringify(decoded.slice(0, 24)))

// 4) Each step: registersAfter == previous registers + changedRegisters
let cumulative = Object.fromEntries(Object.entries(data.initialRegisters).map(([k, v]) => [k, hexToInt(v)]))
for (const step of data.steps) {
  for (const [k, v] of Object.entries(step.changedRegisters)) cumulative[k] = hexToInt(v)
  const match = Object.entries(step.registersAfter).every(([k, v]) => intToHex(cumulative[k]) === v)
  check(`step ${step.step} (${step.instruction}): registersAfter is consistent`, match)
}
const finalMatch = Object.entries(data.finalRegisters).every(([k, v]) => intToHex(cumulative[k]) === v)
check('finalRegisters matches cumulative result after last step', finalMatch)

// 5) Step 1 spot-checks (the values verified live in the browser)
const s1 = data.steps[0]
check('step 1 sets $v0=0x00000004 and PC=0x00400004',
  s1.changedRegisters['$v0'] === '0x00000004' && s1.changedRegisters.PC === '0x00400004')

// 6) Search expectations recount from projectFiles in the JSON
for (const exp of data.searchExpectations) {
  let total = 0
  const perFile = {}
  for (const [name, content] of Object.entries(data.projectFiles)) {
    let c = 0
    for (const line of content.split('\n')) {
      let pos = 0
      const hay = line.toLowerCase()
      while (true) {
        const idx = hay.indexOf(exp.query.toLowerCase(), pos)
        if (idx === -1) break
        c++
        pos = idx + Math.max(1, exp.query.length)
      }
    }
    perFile[name] = c
    total += c
  }
  const ok = total === exp.expectedTotal &&
    Object.entries(perFile).every(([k, v]) => exp.perFile[k] === v)
  check(`search "${exp.query}": ${total} occurrences (expected ${exp.expectedTotal})`, ok, JSON.stringify(perFile))
}

// 7) Outline expectations point at the right lines in demo.asm
const asmLines = demoAsm.split('\n')
for (const item of data.outlineExpectations) {
  const lineText = (asmLines[item.line - 1] ?? '').trim()
  const ok = item.kind === 'global' ? lineText.includes(item.label) : lineText.startsWith(item.label)
  check(`outline "${item.label}" at line ${item.line} (${item.kind})`, ok, `line is: ${lineText}`)
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
