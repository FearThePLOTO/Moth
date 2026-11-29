# src/moth/interpreter_control.py
#
# Control flow helpers: where a branch or a jump sends the PC.

from moth.bits import u32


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
