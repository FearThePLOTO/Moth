import type * as Monaco from 'monaco-editor'

export const MIPS_LANGUAGE_ID = 'mips'

const instructions = [
  'add','addu','addi','addiu','sub','subu','mul','mult','multu','div','divu',
  'and','andi','or','ori','xor','xori','nor','slt','slti','sltiu','sll','srl','sra','sllv','srlv','srav',
  'lw','sw','lb','sb','lh','sh','lui','la','li','move','mfhi','mflo','mthi','mtlo',
  'beq','bne','bgtz','blez','bltz','bgez','j','jal','jr','jalr',
  'syscall','nop'
]

const registers = [
  '$zero','$at','$v0','$v1','$a0','$a1','$a2','$a3',
  '$t0','$t1','$t2','$t3','$t4','$t5','$t6','$t7','$t8','$t9',
  '$s0','$s1','$s2','$s3','$s4','$s5','$s6','$s7',
  '$gp','$sp','$fp','$ra',
  '$0','$1','$2','$3','$4','$5','$6','$7','$8','$9','$10','$11','$12','$13','$14','$15',
  '$16','$17','$18','$19','$20','$21','$22','$23','$24','$25','$26','$27','$28','$29','$30','$31'
]

export function registerMipsLanguage(monaco: typeof Monaco) {
  if (monaco.languages.getLanguages().some((l) => l.id === MIPS_LANGUAGE_ID)) return

  monaco.languages.register({ id: MIPS_LANGUAGE_ID })

  monaco.languages.setMonarchTokensProvider(MIPS_LANGUAGE_ID, {
    ignoreCase: true,
    instructions,
    registers,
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
}
