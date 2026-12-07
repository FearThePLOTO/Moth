// The MIPS language database, generated from the engine by
// `python -m moth.language --write`. Do not edit isa.generated.json by hand:
// tests/test_language_info.py fails when it drifts from the assembler.

import raw from './isa.generated.json'

export interface IsaPseudoForm {
  syntax: string
  description: string
}

export interface IsaInstruction {
  mnemonic: string
  format: 'R' | 'I' | 'J'
  opcode: number
  funct: number | null
  syntax: string
  snippet: string
  description: string
  pseudoForms: IsaPseudoForm[]
}

export interface IsaPseudoInstruction {
  mnemonic: string
  forms: IsaPseudoForm[]
  snippet: string
  description: string
}

export interface IsaDirective {
  name: string
  arguments: string
  section: string
  description: string
}

export interface IsaRegister {
  name: string
  number: number
  aliases: string[]
  description: string
}

export interface IsaSyscall {
  service: number
  description: string
}

export interface IsaDatabase {
  version: number
  source: string
  instructions: IsaInstruction[]
  pseudoInstructions: IsaPseudoInstruction[]
  directives: IsaDirective[]
  registers: IsaRegister[]
  syscalls: IsaSyscall[]
}

export const isa = raw as unknown as IsaDatabase

export const instructionByName = new Map(isa.instructions.map((item) => [item.mnemonic, item]))
export const pseudoByName = new Map(isa.pseudoInstructions.map((item) => [item.mnemonic, item]))
export const directiveByName = new Map(isa.directives.map((item) => [item.name, item]))
export const syscallByService = new Map(isa.syscalls.map((item) => [item.service, item]))

export const registerByName = new Map<string, IsaRegister>()
for (const register of isa.registers) {
  registerByName.set(register.name, register)
  for (const alias of register.aliases) registerByName.set(alias, register)
}

/** Names for Monarch highlighting: only what the engine actually accepts. */
export const instructionMnemonics = [
  ...isa.instructions.map((item) => item.mnemonic),
  ...isa.pseudoInstructions.map((item) => item.mnemonic),
]

export const registerTokens = isa.registers.flatMap((item) => [item.name, ...item.aliases])
