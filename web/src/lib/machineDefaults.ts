import type { MemoryRow, Registers } from '../types/moth'

// Initial machine state shown before the engine produces its first snapshot.
export function makeInitialRegisters(): Registers {
  return {
    $zero: 0, $at: 0, $v0: 0, $v1: 0,
    $a0: 0, $a1: 0, $a2: 0, $a3: 0,
    $t0: 0, $t1: 0, $t2: 0, $t3: 0, $t4: 0, $t5: 0, $t6: 0, $t7: 0,
    $s0: 0, $s1: 0, $s2: 0, $s3: 0, $s4: 0, $s5: 0, $s6: 0, $s7: 0,
    $t8: 0, $t9: 0, $gp: 0, $fp: 0, $k0: 0, $k1: 0, $hi: 0, $lo: 0, $sp: 0x7ffffffc, $ra: 0, PC: 0x00400000,
  }
}

export function makeInitialMemory(): MemoryRow[] {
  // No program has been assembled yet; the first engine snapshot fills these.
  return []
}

export function formatHex(value: number, width = 8): string {
  return '0x' + (value >>> 0).toString(16).padStart(width, '0')
}
