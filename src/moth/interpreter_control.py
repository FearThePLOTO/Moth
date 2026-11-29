# src/moth/interpreter_control.py
#
# Control flow helpers: where a branch or a jump sends the PC,
# and what a call frame looks like.

from typing import NamedTuple

from moth.bits import u32


class CallFrame(NamedTuple):
    return_address: int
    label: str | None
    saved_sp: int


def branch_taken(mnemonic: str, rs_value: int, rt_value: int) -> bool:
    if mnemonic == "beq":
        return rs_value == rt_value
    if mnemonic == "bne":
        return rs_value != rt_value
    raise ValueError(f"Not a branch: {mnemonic}")


def branch_target(pc: int, imm: int) -> int:
    # pc is the address of the branch itself.
    # imm is signed and counts words, counted from the next instruction.
    return u32(pc + 4 + imm * 4)


def jump_target(target: int) -> int:
    # target is the 26-bit field. Shift by 2 to get a byte address.
    return u32(target << 2)


def find_label(symbols: dict[str, int], address: int) -> str | None:
    # Nearest label at or before the address. None if there is no such label.
    best_name = None
    best_address = -1

    for name, label_address in symbols.items():
        if best_address < label_address <= address:
            best_name = name
            best_address = label_address

    return best_name


def call_frame(pc: int, target: int, sp: int, symbols: dict[str, int]) -> CallFrame:
    # pc is the address of the jal. The function returns to the next instruction.
    return CallFrame(u32(pc + 4), find_label(symbols, target), sp)
