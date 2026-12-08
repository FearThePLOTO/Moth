const MIPS_EXTENSIONS = ['.asm', '.s', '.mips']

/** Only real assembly sources get the MIPS language and the assembler. */
export function isMipsFile(name: string | null | undefined): boolean {
  if (!name) return false
  const lower = name.toLowerCase()
  return MIPS_EXTENSIONS.some((ext) => lower.endsWith(ext))
}
