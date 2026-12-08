// Completion and hover for MIPS, driven entirely by the generated engine
// database (see isa.generated.json). Nothing here is hand-listed: if the
// engine cannot assemble it, the editor does not suggest it.

import type * as Monaco from 'monaco-editor'
import {
  directiveByName,
  instructionByName,
  isa,
  pseudoByName,
  registerByName,
  type IsaDirective,
  type IsaInstruction,
  type IsaPseudoInstruction,
  type IsaRegister,
  type IsaSyscall,
} from './isa'

const REGISTER_AT_RE = /\$[A-Za-z0-9_]+/g
const REGISTER_TAIL_RE = /\$[A-Za-z0-9_]*$/
const LABEL_RE = /^\s*([A-Za-z_.$][\w.$]*)\s*:/gm

function hex(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, '0')
}

function stripComment(text: string): string {
  let quote: string | null = null
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quote) {
      if (char === quote && text[index - 1] !== '\\') quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '#') return text.slice(0, index)
  }
  return text
}

function labelsIn(model: Monaco.editor.ITextModel): string[] {
  const names = new Set<string>()
  for (const match of model.getValue().matchAll(LABEL_RE)) names.add(match[1])
  return [...names]
}

interface LineContext {
  code: string
  word: string
  wordStart: number
  registerTail: string | null
  statementStart: boolean
  mnemonic: string | null
}

function contextAt(model: Monaco.editor.ITextModel, position: Monaco.Position): LineContext {
  const line = model.getLineContent(position.lineNumber)
  const code = stripComment(line.slice(0, position.column - 1))
  const wordInfo = model.getWordUntilPosition(position)
  const withoutLabel = code.replace(/^\s*[A-Za-z_.$][\w.$]*\s*:\s*/, '')
  const statementStart =
    withoutLabel.trim() === '' || /^\s*[A-Za-z_.$][\w.$]*\s*$/.test(withoutLabel)
  const mnemonic = /^\s*([A-Za-z_.$][\w.$]*)/.exec(withoutLabel)?.[1].toLowerCase() ?? null
  return {
    code,
    word: wordInfo.word,
    wordStart: wordInfo.startColumn,
    registerTail: REGISTER_TAIL_RE.exec(code)?.[0] ?? null,
    statementStart,
    mnemonic,
  }
}

function instructionDoc(item: IsaInstruction): string {
  const encoding =
    item.format === 'R'
      ? `R-type · opcode 0x${hex(item.opcode)} · funct 0x${hex(item.funct ?? 0)}`
      : `${item.format}-type · opcode 0x${hex(item.opcode)}`
  const lines = [
    `**${item.mnemonic}** · ${encoding}`,
    '',
    '```mips',
    item.mnemonic + (item.syntax ? ` ${item.syntax}` : ''),
    '```',
    '',
    item.description,
  ]
  if (item.pseudoForms.length > 0) {
    lines.push('', '**Pseudo forms**')
    for (const form of item.pseudoForms) {
      lines.push(`- \`${form.syntax}\`${form.description ? ` — ${form.description}` : ''}`)
    }
  }
  return lines.join('\n')
}

function pseudoDoc(item: IsaPseudoInstruction): string {
  const lines = [
    `**${item.mnemonic}** · pseudo-instruction`,
    '',
    '```mips',
    item.forms[0]?.syntax ?? item.mnemonic,
    '```',
    '',
    item.description,
    '',
    '**All supported forms**',
  ]
  for (const form of item.forms) {
    lines.push(`- \`${form.syntax}\`${form.description ? ` — ${form.description}` : ''}`)
  }
  return lines.join('\n')
}

function directiveDoc(item: IsaDirective): string {
  return [
    `**${item.name}** · directive`,
    '',
    '```mips',
    `${item.name}${item.arguments ? ` ${item.arguments}` : ''}`,
    '```',
    '',
    item.description,
    '',
    `Segment: \`${item.section}\``,
  ].join('\n')
}

function registerDoc(item: IsaRegister): string {
  const lines = [`**${item.name}** · register ${item.number}`, '', item.description]
  if (item.aliases.length > 0) {
    lines.push('', `Aliases: ${item.aliases.map((alias) => `\`${alias}\``).join(', ')}`)
  }
  return lines.join('\n')
}

function syscallDoc(item: IsaSyscall): string {
  return [
    `**syscall ${item.service}**`,
    '',
    item.description,
    '',
    `Set \`$v0 = ${item.service}\` and run \`syscall\`.`,
  ].join('\n')
}

type ItemRange = Monaco.languages.CompletionItem['range']

function instructionItem(
  monaco: typeof Monaco,
  item: IsaInstruction,
  range: ItemRange,
): Monaco.languages.CompletionItem {
  const hasOperands = item.syntax !== ''
  return {
    label: { label: item.mnemonic, description: item.syntax || item.format },
    kind: monaco.languages.CompletionItemKind.Function,
    detail: hasOperands ? `${item.format}-type · ${item.syntax}` : `${item.format}-type`,
    documentation: { value: instructionDoc(item) },
    insertText: hasOperands ? `${item.mnemonic} ${item.snippet}` : item.mnemonic,
    insertTextRules: hasOperands
      ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
      : undefined,
    sortText: `0_${item.mnemonic}`,
    range,
  }
}

function pseudoItem(
  monaco: typeof Monaco,
  item: IsaPseudoInstruction,
  range: ItemRange,
): Monaco.languages.CompletionItem {
  return {
    label: { label: item.mnemonic, description: 'pseudo' },
    kind: monaco.languages.CompletionItemKind.Function,
    detail: `pseudo · ${item.forms[0]?.syntax ?? item.mnemonic}`,
    documentation: { value: pseudoDoc(item) },
    insertText: item.snippet,
    insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    sortText: `1_${item.mnemonic}`,
    range,
  }
}

function directiveItem(
  monaco: typeof Monaco,
  item: IsaDirective,
  range: ItemRange,
): Monaco.languages.CompletionItem {
  return {
    label: { label: item.name, description: item.arguments || 'directive' },
    kind: monaco.languages.CompletionItemKind.Keyword,
    detail: `${item.name}${item.arguments ? ` ${item.arguments}` : ''} · ${item.section}`,
    documentation: { value: directiveDoc(item) },
    insertText: item.name + (item.arguments ? ' ' : ''),
    sortText: `2_${item.name}`,
    range,
  }
}

function registerItem(
  monaco: typeof Monaco,
  item: IsaRegister,
  range: ItemRange,
): Monaco.languages.CompletionItem {
  return {
    label: item.name,
    kind: monaco.languages.CompletionItemKind.Variable,
    detail: `register ${item.number}`,
    documentation: { value: registerDoc(item) },
    insertText: item.name,
    sortText: `0_${String(item.number).padStart(2, '0')}`,
    range,
  }
}

function labelItem(
  monaco: typeof Monaco,
  label: string,
  range: ItemRange,
): Monaco.languages.CompletionItem {
  return {
    label,
    kind: monaco.languages.CompletionItemKind.Reference,
    detail: 'label in this file',
    insertText: label,
    sortText: `3_${label}`,
    range,
  }
}

function syscallItem(
  monaco: typeof Monaco,
  item: IsaSyscall,
  range: ItemRange,
): Monaco.languages.CompletionItem {
  return {
    label: { label: String(item.service), description: item.description },
    kind: monaco.languages.CompletionItemKind.Value,
    detail: item.description,
    documentation: { value: syscallDoc(item) },
    insertText: String(item.service),
    sortText: `0_${item.service}`,
    range,
  }
}

function isSyscallSetup(code: string): boolean {
  return /^\s*(?:[A-Za-z_.$][\w.$]*\s*:\s*)?(?:li|addi)\s+\$v0\s*,\s*(?:\$zero\s*,\s*)?[^,]*$/i.test(
    code,
  )
}

function instructionContents(item: IsaInstruction): Monaco.IMarkdownString[] {
  const encoding =
    item.format === 'R'
      ? `R-type · opcode 0x${hex(item.opcode)} · funct 0x${hex(item.funct ?? 0)}`
      : `${item.format}-type · opcode 0x${hex(item.opcode)}`
  const contents: Monaco.IMarkdownString[] = [
    { value: `**${item.mnemonic}** · ${encoding}` },
    {
      value: `\`\`\`mips\n${item.mnemonic}${item.syntax ? ` ${item.syntax}` : ''}\n\`\`\``,
    },
    { value: item.description },
  ]
  if (item.pseudoForms.length > 0) {
    contents.push({
      value:
        '**Pseudo forms**\n' +
        item.pseudoForms.map((form) => `- \`${form.syntax}\``).join('\n'),
    })
  }
  return contents
}

function pseudoContents(item: IsaPseudoInstruction): Monaco.IMarkdownString[] {
  const contents: Monaco.IMarkdownString[] = [
    { value: `**${item.mnemonic}** · pseudo-instruction` },
    { value: `\`\`\`mips\n${item.forms[0]?.syntax ?? item.mnemonic}\n\`\`\`` },
    { value: item.description },
  ]
  if (item.forms.length > 1) {
    contents.push({
      value:
        '**All supported forms**\n' +
        item.forms.map((form) => `- \`${form.syntax}\``).join('\n'),
    })
  }
  return contents
}

function directiveContents(item: IsaDirective): Monaco.IMarkdownString[] {
  return [
    { value: `**${item.name}** · directive` },
    {
      value: `\`\`\`mips\n${item.name}${item.arguments ? ` ${item.arguments}` : ''}\n\`\`\``,
    },
    { value: item.description },
    { value: `Segment: \`${item.section}\`` },
  ]
}

function registerContents(item: IsaRegister): Monaco.IMarkdownString[] {
  const contents: Monaco.IMarkdownString[] = [
    { value: `**${item.name}** · register ${item.number}` },
    { value: item.description },
  ]
  if (item.aliases.length > 0) {
    contents.push({
      value: `Aliases: ${item.aliases.map((alias) => `\`${alias}\``).join(', ')}`,
    })
  }
  return contents
}

type FormattedLine =
  | { kind: 'blank' }
  | { kind: 'comment'; comment: string }
  | { kind: 'label'; label: string; comment: string }
  | { kind: 'inst'; label: string; mnemonic: string; ops: string; comment: string }
  | { kind: 'other'; raw: string }

function parseMipsLine(line: string): FormattedLine {
  const raw = line.replace(/\s+$/, '')
  if (raw.trim() === '') return { kind: 'blank' }
  if (raw.trimStart().startsWith('#')) return { kind: 'comment', comment: raw.trim() }

  let quote: string | null = null
  let commentIdx = -1
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (quote) { if (ch === quote && raw[i - 1] !== '\\') quote = null; continue }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === '#') { commentIdx = i; break }
  }
  const code = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw).replace(/\s+$/, '')
  const comment = commentIdx >= 0 ? raw.slice(commentIdx).trim() : ''
  const m = code.match(/^(\s*)([A-Za-z_.$][\w.$]*\s*:)?\s*(.*)$/)
  if (!m) return { kind: 'other', raw: raw.trimEnd() }
  const label = (m[2] ?? '').trim()
  const rest = (m[3] ?? '').trim()
  if (!rest) return { kind: 'label', label, comment }
  const mm = rest.match(/^([A-Za-z_.$][\w.$]*)(?:\s+(.*))?$/)
  if (!mm) return { kind: 'other', raw: raw.trimEnd() }
  const mnemonic = mm[1]
  const opsRaw = (mm[2] ?? '').trim()
  const isDirective = mnemonic.startsWith('.')
  // Don't reflow directive/data operands (strings/spacing can be meaningful).
  const ops = isDirective
    ? opsRaw
    : opsRaw
      ? opsRaw.split(',').map((x) => x.trim()).filter((x, i, a) => !(x === '' && i === a.length - 1)).join(', ')
      : ''
  if (isDirective) {
    const body = ops ? `${mnemonic} ${ops}` : mnemonic
    const prefix = label ? `${label} ` : '    '
    const text = `${prefix}${body}`.trimEnd()
    return { kind: 'other', raw: comment ? `${text}  ${comment}` : text }
  }
  return { kind: 'inst', label, mnemonic, ops, comment }
}

function formatMipsSource(source: string): string {
  const lines = source.split(/\r?\n/).map(parseMipsLine)
  const out = lines.map((line): string => {
    if (line.kind === 'blank') return ''
    if (line.kind === 'comment') return line.comment
    if (line.kind === 'label') return line.comment ? `${line.label}  ${line.comment}` : line.label
    if (line.kind === 'other') return line.raw
    return ''
  })

  // Align contiguous instruction blocks (no blank line / label-only line break).
  let i = 0
  while (i < lines.length) {
    if (lines[i].kind !== 'inst') { i += 1; continue }
    let j = i
    let maxMnemonic = 0
    let maxOps = 0
    while (j < lines.length && lines[j].kind === 'inst') {
      const l = lines[j] as Extract<FormattedLine, { kind: 'inst' }>
      maxMnemonic = Math.max(maxMnemonic, l.mnemonic.length)
      maxOps = Math.max(maxOps, l.ops.length)
      j += 1
    }
    for (let k = i; k < j; k += 1) {
      const l = lines[k] as Extract<FormattedLine, { kind: 'inst' }>
      const inst = l.ops ? `${l.mnemonic.padEnd(maxMnemonic, ' ')}  ${l.ops}` : l.mnemonic
      if (l.label) {
        // Keep label on the same line to avoid shifting line numbers/breakpoints.
        const base = `${l.label} ${inst}`
        const padded = base.padEnd(l.label.length + 1 + maxMnemonic + (maxOps ? 2 + maxOps : 0), ' ')
        out[k] = l.comment ? `${padded}  ${l.comment}`.trimEnd() : base.trimEnd()
      } else {
        const padded = `    ${inst}`.padEnd(4 + maxMnemonic + (maxOps ? 2 + maxOps : 0), ' ')
        out[k] = l.comment ? `${padded}  ${l.comment}`.trimEnd() : `    ${inst}`.trimEnd()
      }
    }
    i = j
  }

  return out.join('\n')
}

export function registerMipsIntellisense(monaco: typeof Monaco, languageId: string) {
  monaco.languages.registerCompletionItemProvider(languageId, {
    triggerCharacters: ['$', '.'],
    provideCompletionItems(model, position) {
      const context = contextAt(model, position)
      const suggestions: Monaco.languages.CompletionItem[] = []
      const lineRange = (startColumn: number): ItemRange => ({
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn,
        endColumn: position.column,
      })

      // A register being typed: `$t` replaces the whole token, `$` included.
      if (context.registerTail !== null) {
        const range = lineRange(position.column - context.registerTail.length)
        for (const register of isa.registers) {
          suggestions.push(registerItem(monaco, register, range))
        }
        return { suggestions }
      }

      const wordRange = lineRange(context.wordStart)

      // Start of a statement: instructions, pseudo-instructions and directives.
      if (context.statementStart) {
        for (const item of isa.instructions) {
          suggestions.push(instructionItem(monaco, item, wordRange))
        }
        for (const item of isa.pseudoInstructions) {
          suggestions.push(pseudoItem(monaco, item, wordRange))
        }
        for (const item of isa.directives) {
          suggestions.push(directiveItem(monaco, item, wordRange))
        }
        return { suggestions }
      }

      // `li $v0, ...` / `addi $v0, $zero, ...`: suggest the real services.
      if (context.mnemonic && isSyscallSetup(context.code) && /\$v0\s*,/.test(context.code)) {
        for (const item of isa.syscalls) {
          suggestions.push(syscallItem(monaco, item, wordRange))
        }
      }

      for (const register of isa.registers) {
        suggestions.push(registerItem(monaco, register, wordRange))
      }
      for (const label of labelsIn(model)) {
        suggestions.push(labelItem(monaco, label, wordRange))
      }
      return { suggestions }
    },
  })

  monaco.languages.registerHoverProvider(languageId, {
    provideHover(model, position) {
      const line = model.getLineContent(position.lineNumber)

      REGISTER_AT_RE.lastIndex = 0
      let registerMatch: RegExpExecArray | null
      while ((registerMatch = REGISTER_AT_RE.exec(line)) !== null) {
        const start = registerMatch.index + 1
        const end = registerMatch.index + registerMatch[0].length
        if (position.column < start || position.column > end) continue
        const register = registerByName.get(registerMatch[0].toLowerCase())
        if (!register) return null
        return {
          range: new monaco.Range(position.lineNumber, start, position.lineNumber, end + 1),
          contents: registerContents(register),
        }
      }

      const wordInfo = model.getWordAtPosition(position)
      if (!wordInfo) return null
      const word = wordInfo.word.toLowerCase()
      const range = new monaco.Range(
        position.lineNumber,
        wordInfo.startColumn,
        position.lineNumber,
        wordInfo.endColumn,
      )

      const instruction = instructionByName.get(word)
      if (instruction) return { range, contents: instructionContents(instruction) }

      const pseudo = pseudoByName.get(word)
      if (pseudo) return { range, contents: pseudoContents(pseudo) }

      const directive = directiveByName.get(word.startsWith('.') ? word : `.${word}`)
      if (directive) return { range, contents: directiveContents(directive) }

      return null
    },
  })

  monaco.languages.registerDefinitionProvider(languageId, {
    provideDefinition(model, position) {
      const word = model.getWordAtPosition(position)
      if (!word) return null
      const name = word.word
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const locations: Monaco.languages.Location[] = []
      for (let lineNumber = 1; lineNumber <= model.getLineCount(); lineNumber += 1) {
        const text = model.getLineContent(lineNumber)
        const m = text.match(new RegExp(`^(\\s*)(${escaped})\\s*:`, 'i'))
        if (!m) continue
        const start = (m[1]?.length ?? 0) + 1
        locations.push({ uri: model.uri, range: new monaco.Range(lineNumber, start, lineNumber, start + name.length) })
      }
      return locations
    },
  })

  monaco.languages.registerReferenceProvider(languageId, {
    provideReferences(model, position, context) {
      const word = model.getWordAtPosition(position)
      if (!word) return []
      const name = word.word
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`\\b${escaped}\\b`, 'gi')
      const out: Monaco.languages.Location[] = []
      for (let lineNumber = 1; lineNumber <= model.getLineCount(); lineNumber += 1) {
        const raw = model.getLineContent(lineNumber)
        const text = stripComment(raw)
        const defMatch = raw.match(new RegExp(`^(\\s*)(${escaped})\\s*:`, 'i'))
        let m: RegExpExecArray | null
        while ((m = re.exec(text)) !== null) {
          const start = m.index + 1
          const end = start + m[0].length
          const isDef = !!defMatch && start === (defMatch[1]?.length ?? 0) + 1
          if (!context.includeDeclaration && isDef) continue
          out.push({ uri: model.uri, range: new monaco.Range(lineNumber, start, lineNumber, end) })
        }
      }
      return out
    },
  })

  monaco.languages.registerDocumentSymbolProvider(languageId, {
    provideDocumentSymbols(model) {
      const symbols: Monaco.languages.DocumentSymbol[] = []
      for (let lineNumber = 1; lineNumber <= model.getLineCount(); lineNumber += 1) {
        const text = model.getLineContent(lineNumber)
        const label = text.match(/^(\s*)([A-Za-z_.$][\w.$]*)\s*:/)
        if (label) {
          const name = label[2]
          const start = (label[1]?.length ?? 0) + 1
          const range = new monaco.Range(lineNumber, start, lineNumber, start + name.length)
          symbols.push({ name, kind: monaco.languages.SymbolKind.Function, range, selectionRange: range, detail: 'label', tags: [] })
          continue
        }
        const dir = text.match(/^\s*(\.(?:data|text|globl|kdata|ktext))\b/i)
        if (dir) {
          const name = dir[1].toLowerCase()
          const start = (text.toLowerCase().indexOf(name) + 1) || 1
          const range = new monaco.Range(lineNumber, start, lineNumber, start + name.length)
          symbols.push({ name, kind: monaco.languages.SymbolKind.Module, range, selectionRange: range, detail: 'section', tags: [] })
        }
      }
      return symbols
    },
  })

  monaco.languages.registerSignatureHelpProvider(languageId, {
    signatureHelpTriggerCharacters: [' ', ',', '	'],
    provideSignatureHelp(model, position) {
      const code = stripComment(model.getLineContent(position.lineNumber).slice(0, position.column - 1))
      const withoutLabel = code.replace(/^\s*[A-Za-z_.$][\w.$]*\s*:\s*/, '')
      const m = withoutLabel.match(/^\s*([A-Za-z_.$][\w.$]*)\b\s*(.*)$/)
      if (!m) return null
      const mnemonic = m[1].toLowerCase()
      const instruction = instructionByName.get(mnemonic)
      const pseudo = pseudoByName.get(mnemonic)
      const forms = instruction
        ? [{ label: `${instruction.mnemonic} ${instruction.syntax}`.trim(), doc: instruction.description, params: instruction.syntax ? instruction.syntax.split(',').map((p) => p.trim()).filter(Boolean) : [] }]
        : pseudo
          ? pseudo.forms.map((f) => ({ label: f.syntax, doc: f.description || pseudo.description, params: f.syntax.replace(/^[^\s]+\s*/, '').split(',').map((p) => p.trim()).filter(Boolean) }))
          : []
      if (forms.length === 0) return null
      const after = m[2] ?? ''
      const activeParameter = after.trim() === '' ? 0 : after.split(',').length - 1
      return {
        value: {
          activeSignature: 0,
          activeParameter: Math.max(0, activeParameter),
          signatures: forms.map((f) => ({
            label: f.label,
            documentation: f.doc,
            parameters: f.params.map((p) => ({ label: p })),
          })),
        },
        dispose: () => {},
      }
    },
  })

  monaco.languages.registerDocumentFormattingEditProvider(languageId, {
    provideDocumentFormattingEdits(model) {
      const formatted = formatMipsSource(model.getValue())
      if (formatted === model.getValue()) return []
      return [{ range: model.getFullModelRange(), text: formatted }]
    },
  })
}
