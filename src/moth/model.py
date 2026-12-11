from dataclasses import dataclass, field


@dataclass
class Instruction:
    address: int
    line: int
    text: str
    mnemonic: str
    operands: str
    word: int | None = None


@dataclass
class Error:
    line: int
    column: int
    message: str


@dataclass
class Program:
    instructions: list[Instruction]
    symbols: dict[str, int]
    errors: list[Error]
    data: dict[int, int]
    # Zero-filled .space ranges as (start_address, size); kept sparse in
    # `data` so snapshots stay small, recorded so the UI can show them.
    reservations: list[tuple[int, int]] = field(default_factory=list)
