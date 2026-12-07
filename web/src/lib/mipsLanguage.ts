import type * as Monaco from 'monaco-editor'
import { instructionMnemonics, registerTokens } from './isa'
import { registerMipsIntellisense } from './mipsIntellisense'

export const MIPS_LANGUAGE_ID = 'mips'

let languageRegistered = false

export function registerMipsLanguage(monaco: typeof Monaco) {
  // Monaco ships a basic `mips` language, so the id already exists. We still
  // install our engine-driven tokenizer and providers over it (the old
  // early-return silently skipped completion and hover).
  if (languageRegistered) return
  languageRegistered = true

  if (!monaco.languages.getLanguages().some((language) => language.id === MIPS_LANGUAGE_ID)) {
    monaco.languages.register({ id: MIPS_LANGUAGE_ID })
  }

  monaco.languages.setMonarchTokensProvider(MIPS_LANGUAGE_ID, {
    ignoreCase: true,
    instructions: instructionMnemonics,
    registers: registerTokens,
    tokenizer: {
      root: [
        [/#.*$/, 'comment'],
        [/".*?"/, 'string'],
        [/'[^']*'/, 'string'],
        [/\b\d+\b/, 'number'],
        [/\b0x[0-9a-fA-F]+\b/, 'number'],
        [/-?\b\d+\b/, 'number'],
        [/\$[a-z0-9]+/, { cases: { '@registers': 'variable.predefined', '@default': 'variable' } }],
        [/\b[a-zA-Z_.$][\w.$]*:/, 'type.identifier'],
        [/\.[a-zA-Z_]\w*/, 'keyword'],
        [/\b[a-zA-Z_.$][\w.$]*\b/, {
          cases: {
            '@instructions': 'keyword',
            '@default': 'identifier',
          },
        }],
        [/[,:()]/, 'delimiter'],
      ],
    },
  })

  monaco.languages.setLanguageConfiguration(MIPS_LANGUAGE_ID, {
    comments: { lineComment: '#' },
    brackets: [['(', ')']],
    autoClosingPairs: [{ open: '"', close: '"' }, { open: '(', close: ')' }],
  })

  // Completion and hover read the same generated database as the
  // highlighter, so every suggestion is an instruction the engine accepts.
  registerMipsIntellisense(monaco, MIPS_LANGUAGE_ID)
}
