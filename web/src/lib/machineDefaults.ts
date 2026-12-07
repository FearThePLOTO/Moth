import type { MemoryRow, Registers } from '../types/moth'

// Initial machine state shown before the engine produces its first snapshot.
export function makeInitialRegisters(): Registers {
  return {
    $zero: 0, $at: 0, $v0: 0, $v1: 0,
    $a0: 0, $a1: 0, $a2: 0, $a3: 0,
    $t0: 0, $t1: 0, $t2: 0, $t3: 0, $t4: 0, $t5: 0, $t6: 0, $t7: 0,
    $s0: 0, $s1: 0, $s2: 0, $s3: 0, $s4: 0, $s5: 0, $s6: 0, $s7: 0,
    $t8: 0, $t9: 0, $sp: 0x7fffeffc, $ra: 0, PC: 0x00400000,
  }
}

export function makeInitialMemory(): MemoryRow[] {
  return [
    { address: 0x10010000, bytes: [0x48, 0x65, 0x6c, 0x6c], ascii: 'Hell' },
    { address: 0x10010004, bytes: [0x6f, 0x20, 0x66, 0x72], ascii: 'o fr' },
    { address: 0x10010008, bytes: [0x6f, 0x6d, 0x20, 0x4d], ascii: 'om M' },
    { address: 0x1001000c, bytes: [0x6f, 0x74, 0x68, 0x21], ascii: 'oth!' },
    { address: 0x10010010, bytes: [0x0a, 0x00, 0x00, 0x00], ascii: '.\0\0\0' },
    { address: 0x10010014, bytes: [0x00, 0x00, 0x00, 0x00], ascii: '\0\0\0\0' },
    { address: 0x10010018, bytes: [0x00, 0x00, 0x00, 0x00], ascii: '\0\0\0\0' },
    { address: 0x1001001c, bytes: [0x00, 0x00, 0x00, 0x00], ascii: '\0\0\0\0' },
  ]
}

export function formatHex(value: number, width = 8): string {
  return '0x' + (value >>> 0).toString(16).padStart(width, '0')
}
