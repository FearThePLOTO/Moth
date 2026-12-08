"""Time Interpreter.step() on a loop with a sparse .space data segment.

Run from the repo root: uv run python benchmarks/step_cost.py
"""

import argparse
import time

from moth.asm import assemble
from moth.interpreter import Interpreter
from moth.state import State


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=2000)
    parser.add_argument("--memory-kb", type=int, default=200)
    args = parser.parse_args()
    if args.steps < 1 or args.memory_kb < 0:
        parser.error("steps must be positive and memory-kb cannot be negative")

    program = assemble(
        f"""
        .data
        buf: .space {args.memory_kb * 1024}
        .text
        loop: addi $t0, $t0, 1
              j loop
        """
    )
    assert not program.errors, program.errors

    interp = Interpreter(program, State())
    start = time.perf_counter()
    for _ in range(args.steps):
        interp.step()
    elapsed = time.perf_counter() - start

    # .space reserves addresses without materializing bytes, so this reports
    # the sparse store, not the reservation.
    print(f"{args.steps} steps, {len(interp.state.memory.data)} memory bytes")
    print(f"{elapsed:.3f} s, {elapsed / args.steps * 1e6:.1f} us/step")


if __name__ == "__main__":
    main()
