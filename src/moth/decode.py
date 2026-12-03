# src/moth/decode.py
#
# Turns a 32-bit word into an instruction name and its fields.

from dataclasses import dataclass

from moth.bits import field, sext16
from moth.isa import BY_OPCODE, BY_R


@dataclass(frozen=True)
class Decoded:
    mnemonic: str
    fmt: str
    fields: dict[str, int]


def decode(word: int) -> Decoded:
    opcode = field(word, 31, 26)

    # R-type: SPECIAL is opcode 0, SPECIAL2 is 0x1C
    if opcode in (0x00, 0x1C):
        funct = field(word, 5, 0)
        instruction = BY_R.get((opcode, funct))

        if instruction is None:
            raise ValueError(f"Unknown R-type funct: {funct:#x}")

        fields = {
            "opcode": opcode,
            "rs": field(word, 25, 21),
            "rt": field(word, 20, 16),
            "rd": field(word, 15, 11),
            "shamt": field(word, 10, 6),
            "funct": funct,
        }

        return Decoded(instruction.mnemonic, "R", fields)

    instruction = BY_OPCODE.get(opcode)

    if instruction is None:
        raise ValueError(f"Unknown opcode: {opcode:#x}")

    # J-type
    if instruction.fmt == "J":
        fields = {
            "opcode": opcode,
            "target": field(word, 25, 0),
        }

        return Decoded(instruction.mnemonic, "J", fields)

    # I-type: logical immediates are unsigned, the rest are sign-extended
    imm = field(word, 15, 0)
    fields = {
        "opcode": opcode,
        "rs": field(word, 25, 21),
        "rt": field(word, 20, 16),
        "imm": imm if instruction.unsigned_imm else sext16(imm),
    }

    return Decoded(instruction.mnemonic, "I", fields)
