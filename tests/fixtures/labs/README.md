# Lab fixtures

Copied from the CSE321 lab directory and the MIPS lab exercises. `reference.json`
holds the expected words and final machine state for the programs that run.

The reference data comes from MARS 4.5:

```sh
java -jar Mars.jar nc a dump .text HexText out.hex program.asm
java -jar Mars.jar nc me sm se0 dump .data HexText out.hex \
  '$zero' '$at' '$v0' '$v1' '$a0' '$a1' '$a2' '$a3' \
  '$t0' '$t1' '$t2' '$t3' '$t4' '$t5' '$t6' '$t7' \
  '$s0' '$s1' '$s2' '$s3' '$s4' '$s5' '$s6' '$s7' \
  '$t8' '$t9' '$k0' '$k1' '$gp' '$sp' '$fp' '$ra' program.asm
```

`sm` starts execution at `main`, as QtSPIM does, but MARS only honors it when
`main` is declared `.globl`. The reference run prepends `.globl main` to a
temporary copy, so the fixture is not changed. `se0` keeps the exit code zero
when a program returns through `$ra` into address 0.

The stack is dumped with the address range `0x7fffefc0-0x7fffeffc` and stored as
offsets from the initial stack pointer.

QtSPIM 9.1.24 is GUI-only and has no batch mode, so the stored reference data is
from MARS. Both tools use the same SPIM simulator core.

The expected output adds the Moth newline after print integer and print string.
The test checks that the output without newlines still matches the raw MARS
output, so the text content is not self-referential.

Programs that end with `jr $ra` stop at address 0 in Moth because it has no
startup stub. The test treats that as the end of the program and compares the
state at that point.
