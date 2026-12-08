import type * as Monaco from 'monaco-editor'
import { instructionMnemonics, registerTokens } from './isa'
import { registerMipsIntellisense } from './mipsIntellisense'

export const MIPS_LANGUAGE_ID = 'moth-mips'

let languageRegistered = false

export function registerMipsLanguage(monaco: typeof Monaco) {
  // A dedicated id keeps Monaco's built-in `mips` language from loading and
  // overriding our word pattern and tokenizer.
  if (languageRegistered) return
  languageRegistered = true

  if (!monaco.languages.getLanguages().some((language) => language.id === MIPS_LANGUAGE_ID)) {
    monaco.languages.register({ id: MIPS_LANGUAGE_ID })
  }

  // One token class per thing the assembler understands, so the editor can
  // give each its own color: instructions, directives, registers, labels,
  // numbers, strings, character literals and comments.
  monaco.languages.setMonarchTokensProvider(MIPS_LANGUAGE_ID, {
    ignoreCase: true,
    instructions: instructionMnemonics,
    registers: registerTokens,
    tokenizer: {
      root: [
        [/#.*$/, 'comment'],
        [/\s+/, 'white'],
        // Complete strings, escaped quotes included, and unterminated ones up
        // to the end of the line (a MIPS string cannot span lines).
        [/"(?:\\.|[^"\\])*"/, 'string'],
        [/"(?:\\.|[^"\\])*$/, 'string'],
        [/'[^']*'/, 'string'],
        [/\.[a-zA-Z_]\w*/, 'keyword.directive'],
        [/\b[a-zA-Z_.$][\w.$]*:/, 'type.identifier'],
        [/\$[a-z0-9]+/, { cases: { '@registers': 'variable.predefined', '@default': 'variable' } }],
        [/\b[a-zA-Z_.$][\w.$]*\b/, {
          cases: {
            '@instructions': 'keyword',
            '@default': 'identifier',
          },
        }],
        [/\b0[xX][0-9a-fA-F]+\b/, 'number.hex'],
        [/\b0[bB][01]+\b/, 'number.binary'],
        [/-?\b\d+\b/, 'number'],
        [/[,:()]/, 'delimiter'],
      ],
    },
  })

  monaco.languages.setLanguageConfiguration(MIPS_LANGUAGE_ID, {
    comments: { lineComment: '#' },
    brackets: [['(', ')']],
    autoClosingPairs: [{ open: '"', close: '"' }, { open: '(', close: ')' }],
    // Directives start with a dot, so the dot must be part of the word. The
    // completion range then covers `.te`, not just `te`, and inserting
    // `.text` cannot leave the typed dot behind (`..text`).
    wordPattern: /[\w.$]+/,
  })

  // Completion and hover read the same generated database as the
  // highlighter, so every suggestion is an instruction the engine accepts.
  registerMipsIntellisense(monaco, MIPS_LANGUAGE_ID)
}
