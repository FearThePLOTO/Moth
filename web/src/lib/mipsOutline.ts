export type OutlineKind = 'section' | 'data' | 'function' | 'global'

export interface OutlineSymbol {
  /** 1-based line number */
  line: number
  label: string
  kind: OutlineKind
  /** Section the symbol belongs to, e.g. ".data" / ".text" */
  section: string
}

const SECTION_DIRECTIVES = new Set(['data', 'text', 'kdata', 'ktext', 'rodata', 'sdata', 'sbss', 'bss', 'section'])

/** Remove #-comments and blank out string contents (length-preserving). */
function stripLine(line: string): string {
  let out = ''
  let inString = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inString) {
      if (ch === '\\') {
        out += '  '
        i++
        continue
      }
      if (ch === '"') inString = false
      out += ' '
      continue
    }
    if (ch === '"') {
      inString = true
      out += ' '
      continue
    }
    if (ch === '#') break
    out += ch
  }
  return out
}

function isDataSection(section: string): boolean {
  const s = section.toLowerCase()
  return s.includes('data') || s.includes('bss') || s.includes('rodata')
}

/**
 * Parse a MIPS source file into outline symbols:
 * section directives (.data/.text/...), .globl symbols, and labels
 * (classified as data vs function by the enclosing section).
 */
export function parseMipsOutline(code: string): OutlineSymbol[] {
  const symbols: OutlineSymbol[] = []
  let section = '.text'
  const lines = code.split('\n')

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1
    const clean = stripLine(raw)
    const trimmed = clean.trim()
    if (!trimmed) return

    const directive = trimmed.match(/^\.([A-Za-z]+)\b\s*(.*)$/)
    if (directive) {
      const name = directive[1].toLowerCase()
      const rest = directive[2].trim()
      if (name === 'section') {
        const target = rest.split(/\s+/)[0] || ''
        section = target.startsWith('.') ? target : `.${target || 'text'}`
        symbols.push({ line: lineNo, label: section, kind: 'section', section })
      } else if (SECTION_DIRECTIVES.has(name)) {
        section = `.${name}`
        symbols.push({ line: lineNo, label: section, kind: 'section', section })
      } else if (name === 'globl' || name === 'global') {
        const sym = rest.split(/[\s,]+/).filter(Boolean)[0]
        if (sym) symbols.push({ line: lineNo, label: sym, kind: 'global', section })
      }
      return
    }

    const label = clean.match(/^\s*([A-Za-z_.$][\w.$]*)\s*:/)
    if (label) {
      symbols.push({
        line: lineNo,
        label: label[1],
        kind: isDataSection(section) ? 'data' : 'function',
        section,
      })
    }
  })

  return symbols
}
