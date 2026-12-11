export type RegisterName =
  | '$zero' | '$at' | '$v0' | '$v1'
  | '$a0' | '$a1' | '$a2' | '$a3'
  | '$t0' | '$t1' | '$t2' | '$t3' | '$t4' | '$t5' | '$t6' | '$t7'
  | '$s0' | '$s1' | '$s2' | '$s3' | '$s4' | '$s5' | '$s6' | '$s7'
  | '$t8' | '$t9' | '$gp' | '$fp' | '$k0' | '$k1' | '$hi' | '$lo' | '$sp' | '$ra' | 'PC'

export type Registers = Record<RegisterName, number>

export interface MemoryRow {
  address: number
  bytes: number[]
  ascii: string
}

export interface StepInfo {
  line: number
  pc: number
  instruction: string
  machineWord: number
  changes: Partial<Record<RegisterName, number>>
  note: string
}

export type RunStatus = 'ready' | 'running' | 'paused' | 'finished' | 'error'

export type ValueFormat = 'hex' | 'dec' | 'bin'
