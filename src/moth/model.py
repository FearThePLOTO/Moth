from dataclasses import dataclass, field


@dataclass
class Instruction:
    address: int
    line: int
    text: str
    mnemonic: str
    operands: str
    word: int | None = None
    # Source spans (1-based column, length in characters) of the mnemonic
    # and each operand, recorded in pass 1 for error pointing. Pass 2
    # rewrites mnemonic/operands for pseudo expansions, so these keep
    # pointing at the original source tokens. Operand spans are offsets
    # relative to the operands string.
    mnemonic_column: int | None = None
    mnemonic_length: int = 1
    operands_column: int | None = None
    operand_spans: tuple[tuple[int, int], ...] = ()


@dataclass
class Error:
    line: int
    column: int
    message: str
    length: int = 1

    def to_dict(self) -> dict[str, int | str]:
        """The one wire shape for a diagnostic (lint and assemble alike)."""
        return {
            "line": self.line,
            "column": self.column,
            "length": self.length,
            "message": self.message,
        }


@dataclass
class Program:
    instructions: list[Instruction]
    symbols: dict[str, int]
    errors: list[Error]
    data: dict[int, int]
    # Zero-filled .space ranges as (start_address, size); kept sparse in
    # `data` so snapshots stay small, recorded so the UI can show them.
    reservations: list[tuple[int, int]] = field(default_factory=list)
