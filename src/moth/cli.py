"""Command line interface: assemble, run, and debug a program."""

import argparse
import sys
from pathlib import Path

from moth.asm import assemble
from moth.debugger import Debugger
from moth.interpreter import Interpreter
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import State

HELP = """\
s [n]      step n instructions (default 1)
n          step over the current call
r          run until a breakpoint, the end, or an error
b TARGET   break at a line number, label, or 0x address
d TARGET   delete a breakpoint
p REG      print a register
m ADDR [N] print N words of memory
q          quit
h          this help"""


def _load(path: str):
    """Assemble a file, printing path:line errors. Returns None on failure."""
    try:
        source = Path(path).read_text(encoding="utf-8")
    except OSError as exc:
        print(f"moth: {path}: {exc.strerror}", file=sys.stderr)
        return None

    program = assemble(source)
    for error in program.errors:
        print(f"{path}:{error.line}: {error.message}", file=sys.stderr)
    return None if program.errors else program


def _interpreter(program, inputs):
    state = State()
    state.pc = program.symbols.get("main", state.pc)
    return Interpreter(program, state, inputs=inputs)


def _is_top_level_return(event) -> bool:
    """A top-level jr $ra lands at 0, where Moth has no startup code."""
    return (
        event.reason == "error"
        and event.address == 0
        and event.error is not None
        and "No instruction" in event.error.reason
    )


def _asm(args) -> int:
    program = _load(args.file)
    if program is None:
        return 1

    for instruction in program.instructions:
        print(f"{instruction.address:08X}  {instruction.word:08X}  {instruction.text.strip()}")
    return 0


def _run(args) -> int:
    program = _load(args.file)
    if program is None:
        return 1

    interpreter = _interpreter(program, args.input)
    event = Debugger(interpreter).run()
    sys.stdout.write(interpreter.output)

    if event.reason == "error" and not _is_top_level_return(event):
        print(f"moth: {event.error}", file=sys.stderr)
        return 1
    return 0


def _resolve(debugger, token: str) -> int:
    if token in debugger.program.symbols:
        return debugger.address_for_label(token)
    if token.lower().startswith("0x"):
        return int(token, 16)
    return debugger.address_for_line(int(token))


def _show(debugger, by_address, reason: str | None = None) -> None:
    instruction = by_address.get(debugger.pc)
    text = "" if instruction is None else f"  {instruction.text.strip()}"
    prefix = f"[{reason}] " if reason else ""
    print(f"{prefix}0x{debugger.pc:08X}{text}")


def _print_register(debugger, token: str) -> None:
    name = token if token.startswith("$") else f"${token}"
    number = REGISTER_NAME_TO_NUMBER.get(name)
    if number is None:
        raise ValueError(f'unknown register "{token}"')

    value = debugger.state.read_reg(number)
    signed = value - 0x100000000 if value & 0x80000000 else value
    print(f"{name} = 0x{value:08X} ({signed})")


def _print_memory(debugger, parts: list[str]) -> None:
    if not parts:
        raise ValueError("usage: m ADDR [N]")

    address = int(parts[0], 0)
    if address % 4:
        raise ValueError(f"address 0x{address:08X} is not word aligned")
    count = int(parts[1]) if len(parts) > 1 else 1
    for index in range(count):
        at = address + index * 4
        print(f"0x{at:08X}: 0x{debugger.state.memory.read_word(at):08X}")


def _debug(args) -> int:
    program = _load(args.file)
    if program is None:
        return 1

    debugger = Debugger(_interpreter(program, args.input))
    by_address = {instruction.address: instruction for instruction in program.instructions}
    _show(debugger, by_address)

    while True:
        try:
            line = input("(moth) ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            return 0

        if not line:
            continue

        command, _, rest = line.partition(" ")
        rest = rest.strip()
        event = None

        try:
            if command in {"q", "quit"}:
                return 0
            if command in {"h", "help"}:
                print(HELP)
                continue
            if command in {"s", "step"}:
                count = int(rest) if rest else 1
                for _ in range(count):
                    event = debugger.step()
                    if event.reason in {"finished", "error"}:
                        break
            elif command in {"n", "next"}:
                event = debugger.step_over()
            elif command in {"r", "run"}:
                event = debugger.run()
            elif command in {"b", "break"}:
                address = _resolve(debugger, rest)
                debugger.set_breakpoint(address)
                print(f"breakpoint at 0x{address:08X}")
                continue
            elif command in {"d", "delete"}:
                address = _resolve(debugger, rest)
                debugger.clear_breakpoint(address)
                print(f"removed breakpoint at 0x{address:08X}")
                continue
            elif command in {"p", "print"}:
                _print_register(debugger, rest)
                continue
            elif command in {"m", "memory"}:
                _print_memory(debugger, rest.split())
                continue
            else:
                print(f'moth: unknown command "{command}", type h for help', file=sys.stderr)
                continue
        except ValueError as exc:
            print(f"moth: {exc}", file=sys.stderr)
            continue

        if event is None:
            continue

        if event.error is not None:
            print(f"error: {event.error}")
        else:
            _show(debugger, by_address, event.reason)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="moth", description="MIPS assembler and step debugger")
    commands = parser.add_subparsers(dest="command", required=True)

    asm = commands.add_parser("asm", help="print the machine word for each instruction")
    asm.add_argument("file")
    asm.set_defaults(func=_asm)

    for name, handler, help_text in (
        ("run", _run, "run a program to the end"),
        ("debug", _debug, "step through a program"),
    ):
        command = commands.add_parser(name, help=help_text)
        command.add_argument("file")
        command.add_argument(
            "--input",
            action="append",
            default=[],
            metavar="VALUE",
            help="preload a value for a read syscall, repeat for more",
        )
        command.set_defaults(func=handler)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
