"""Time repeated stores into a large data segment.

Run from the repo root: .venv/bin/python benchmarks/store_cost.py
"""

import argparse
import time

from moth.asm import assemble
from moth.interpreter import Interpreter
from moth.state import State


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stores", type=int, default=100_000)
    args = parser.parse_args()
    if args.stores < 1:
        parser.error("stores must be positive")

    program = assemble(
        f"""
        .data
        buf: .space {args.stores * 4}
        .text
              la   $t2, buf
              li   $t1, {args.stores}
        loop: sw   $t1, 0($t2)
              addi $t2, $t2, 4
              addi $t1, $t1, -1
              bne  $t1, $zero, loop
              li   $v0, 10
              syscall
        """
    )
    assert not program.errors, program.errors

    interp = Interpreter(program, State())
    start = time.perf_counter()
    steps = 0
    while not interp.halted:
        interp.step()
        steps += 1
    elapsed = time.perf_counter() - start

    print(f"{args.stores} stores, {len(interp.state.memory.data)} memory bytes")
    print(f"{steps} steps, {elapsed:.3f} s, {elapsed / steps * 1e6:.1f} us/step")


if __name__ == "__main__":
    main()
