const MIPS_EXTENSIONS = ['.asm', '.s']

/** Only real assembly sources get the MIPS language and the assembler. */
export function isMipsFile(name: string | null | undefined): boolean {
  if (!name) return false
  const lower = name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  return dot >= 0 && MIPS_EXTENSIONS.includes(lower.slice(dot))
}
