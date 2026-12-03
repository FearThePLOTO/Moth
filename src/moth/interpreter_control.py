# src/moth/interpreter_control.py
#
# Control flow: branches, jumps, calls and returns.
# Each function works out where the PC goes next.

from typing import NamedTuple

from moth.bits import u32
from moth.model import Program
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import State

RA = REGISTER_NAME_TO_NUMBER["$ra"]
SP = REGISTER_NAME_TO_NUMBER["$sp"]

CONTROL_MNEMONICS = frozenset({"beq", "bne", "bltz", "j", "jal", "jr"})


class CallFrame(NamedTuple):
    return_address: int
    label: str | None
    saved_sp: int


def branch_taken(mnemonic: str, rs_value: int, rt_value: int) -> bool:
    if mnemonic == "beq":
        return rs_value == rt_value
    if mnemonic == "bne":
        return rs_value != rt_value
    if mnemonic == "bltz":
        return bool(rs_value & 0x80000000)
    raise ValueError(f"Not a branch: {mnemonic}")


def branch_target(pc: int, imm: int) -> int:
    # pc is the address of the branch itself.
    # imm is signed and counts words, counted from the next instruction.
    return u32(pc + 4 + imm * 4)


def jump_target(pc: int, target: int) -> int:
    # Top 4 bits come from PC + 4, the low 28 bits from the 26-bit field << 2.
    return u32(((pc + 4) & 0xF0000000) | (target << 2))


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


def execute_control(
    mnemonic: str,
    fields: dict[str, int],
    state: State,
    program: Program,
    call_stack: list[CallFrame],
) -> int:
    # state.pc is the address of this instruction. Returns the next PC.
    pc = state.pc

    if mnemonic in ("beq", "bne", "bltz"):
        rs_value = state.read_reg(fields["rs"])
        rt_value = 0 if mnemonic == "bltz" else state.read_reg(fields["rt"])
        if branch_taken(mnemonic, rs_value, rt_value):
            return branch_target(pc, fields["imm"])
        return u32(pc + 4)

    if mnemonic == "j":
        return jump_target(pc, fields["target"])

    if mnemonic == "jal":
        target = jump_target(pc, fields["target"])
        sp = state.read_reg(SP)
        call_stack.append(call_frame(pc, target, sp, program.symbols))
        state.write_reg(RA, pc + 4)
        return target

    if mnemonic == "jr":
        target = state.read_reg(fields["rs"])
        if call_stack and target == call_stack[-1].return_address:
            call_stack.pop()
        return target

    raise ValueError(f"Not a control flow instruction: {mnemonic}")
