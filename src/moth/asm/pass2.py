"""Pass 2: expand pseudo-ops, resolve labels and fill in machine words."""

import re

from ..encode import i_type, j_type, r_type
from ..isa import BY_NAME
from ..model import Error, Program
from ..registers import REGISTER_NAME_TO_NUMBER
from .pass1 import parse_integer, split_operands
from .pseudo import _imm, expand

SHIFTS = {"sll", "srl", "sra"}
SHIFT_V = {"sllv"}
PAIR_R = {"mult", "div"}
ONE_R = {"jr"}
HILO_R = {"mfhi", "mflo"}
THREE_R = {
    "add",
    "addu",
    "sub",
    "subu",
    "and",
    "or",
    "xor",
    "nor",
    "slt",
    "sltu",
    "mul",
}
LOAD_STORE = {"lb", "lh", "lw", "lbu", "lhu", "sb", "sh", "sw"}
SIGNED_I = {"addi", "addiu", "slti", "sltiu", "beq", "bne"}
UNSIGNED_I = {"andi", "ori", "xori", "lui"}
MEMORY_FORM = re.compile(r"([^()]+)\(\s*([^()]+)\s*\)")

Span = tuple[int, int]


class EncodeError(ValueError):
    """A ValueError carrying the source span of the offending operand."""

    def __init__(self, message: str, span: Span | None = None) -> None:
        super().__init__(message)
        self.span = span


def _source_spans(instruction) -> tuple[Span | None, ...]:
    """Absolute (column, length) span per source operand of an instruction."""
    if instruction.operands_column is None:
        return ()
    return tuple(
        (instruction.operands_column + offset, max(1, length))
        for offset, length in instruction.operand_spans
    )


def _mnemonic_span(instruction) -> Span | None:
    if instruction.mnemonic_column is None:
        return None
    return (instruction.mnemonic_column, max(1, instruction.mnemonic_length))


def _pseudo_span(
    error: Exception,
    source_mnemonic: str,
    source_operands: str,
    spans: tuple[Span | None, ...],
) -> Span | None:
    """Best known source operand for a pseudo-expansion failure, if any."""
    message = str(error)
    operands = split_operands(source_operands)

    if source_mnemonic == "li" and "does not fit in 32 bits" in message and len(spans) > 1:
        return spans[1]

    quoted = re.search(r'"([^"]+)"', message)
    if quoted is None:
        return None
    token = quoted.group(1)
    for operand, span in zip(operands, spans, strict=False):
        if operand.strip() == token:
            return span
    for operand, span in zip(operands, spans, strict=False):
        text = operand.strip()
        if text.startswith(token) and len(text) > len(token) and text[len(token)] in "+-(":
            return span
    return None


def add_error(program: Program, line: int, message: str, span: Span | None = None) -> None:
    column, length = span if span is not None else (1, 1)
    program.errors.append(
        Error(line=line, column=max(1, column), message=message, length=max(1, length))
    )


def register(token: str, line: int, span: Span | None = None) -> int:
    number = REGISTER_NAME_TO_NUMBER.get(token.strip().lower())
    if number is None:
        raise EncodeError(f'bad register "{token.strip()}"', span)
    return number


def immediate(token: str, signed: bool, line: int, span: Span | None = None) -> int:
    try:
        value = _imm(token)
    except ValueError as exc:
        raise EncodeError(str(exc), span) from exc
    low, high = (-32768, 32767) if signed else (0, 65535)
    if not low <= value <= high:
        raise EncodeError(f"immediate {value} does not fit in 16 bits", span)
    return value & 0xFFFF


def label_address(token: str, program: Program, line: int, span: Span | None = None) -> int:
    address = program.symbols.get(token.strip())
    if address is None:
        raise EncodeError(f'undefined label "{token.strip()}"', span)
    return address


def expected_operand_count(mnemonic: str) -> int:
    if mnemonic in {"syscall", "break"}:
        return 0
    if mnemonic in ONE_R or mnemonic in HILO_R or mnemonic in {"j", "jal"}:
        return 1
    if mnemonic in PAIR_R or mnemonic in LOAD_STORE or mnemonic in {"lui", "bltz"}:
        return 2
    return 3


def branch_offset(
    token: str, address: int, program: Program, line: int, span: Span | None = None
) -> int:
    """Return the signed word offset for a label or a numeric offset."""
    try:
        offset = parse_integer(token)
        distance = offset * 4
    except ValueError:
        distance = label_address(token, program, line, span) - (address + 4)
        offset = distance // 4

    if not -32768 <= offset <= 32767:
        raise EncodeError(f"branch target is {abs(distance)} bytes away, the limit is 131068", span)
    return offset


def _memory_subspan(operand_span: Span | None, start: int, text: str) -> Span | None:
    """Span of a group inside a memory operand, shifted into source columns."""
    if operand_span is None:
        return None
    leading = len(text) - len(text.lstrip())
    return (operand_span[0] + start + leading, max(1, len(text.strip())))


def encode(
    mnemonic: str,
    operands: str,
    address: int,
    program: Program,
    line: int,
    spans: tuple[Span | None, ...] | None = None,
) -> int:
    """Encode one real instruction. Raises ValueError with a beginner-friendly message.

    ``spans`` carries the source span of each operand (pass 2 supplies it for
    direct instructions); errors then point at the offending operand.
    """
    row = BY_NAME.get(mnemonic)
    if row is None:
        raise EncodeError(f'unknown mnemonic "{mnemonic}"')

    ops = split_operands(operands)
    expected = expected_operand_count(mnemonic)
    if expected is not None and len(ops) != expected:
        raise EncodeError(f"expected {expected} operands for {mnemonic}, got {len(ops)}")

    def span_at(index: int) -> Span | None:
        if spans is None or index >= len(spans):
            return None
        return spans[index]

    if row.fmt == "R":
        if mnemonic in {"syscall", "break"}:
            return r_type(row.opcode, 0, 0, 0, 0, row.funct)
        if mnemonic in ONE_R:
            return r_type(row.opcode, register(ops[0], line, span_at(0)), 0, 0, 0, row.funct)
        if mnemonic in HILO_R:
            return r_type(row.opcode, 0, 0, register(ops[0], line, span_at(0)), 0, row.funct)
        if mnemonic in PAIR_R:
            return r_type(
                row.opcode,
                register(ops[0], line, span_at(0)),
                register(ops[1], line, span_at(1)),
                0,
                0,
                row.funct,
            )
        if mnemonic in SHIFTS:
            try:
                shamt = parse_integer(ops[2])
            except ValueError as exc:
                raise EncodeError(str(exc), span_at(2)) from exc
            if not 0 <= shamt <= 31:
                raise EncodeError(f"shift amount {shamt} must be between 0 and 31", span_at(2))
            return r_type(
                row.opcode,
                0,
                register(ops[1], line, span_at(1)),
                register(ops[0], line, span_at(0)),
                shamt,
                row.funct,
            )
        if mnemonic in SHIFT_V:
            return r_type(
                row.opcode,
                register(ops[2], line, span_at(2)),
                register(ops[1], line, span_at(1)),
                register(ops[0], line, span_at(0)),
                0,
                row.funct,
            )
        if mnemonic in THREE_R:
            return r_type(
                row.opcode,
                register(ops[1], line, span_at(1)),
                register(ops[2], line, span_at(2)),
                register(ops[0], line, span_at(0)),
                0,
                row.funct,
            )
        raise EncodeError(f"cannot encode {mnemonic}")

    if row.fmt == "I":
        if mnemonic == "bltz":
            offset = branch_offset(ops[1], address, program, line, span_at(1))
            return i_type(row.opcode, register(ops[0], line, span_at(0)), 0, offset)

        if mnemonic in {"beq", "bne"}:
            offset = branch_offset(ops[2], address, program, line, span_at(2))
            return i_type(
                row.opcode,
                register(ops[0], line, span_at(0)),
                register(ops[1], line, span_at(1)),
                offset,
            )

        if mnemonic in LOAD_STORE:
            memory_operand = ops[1].strip()
            match = MEMORY_FORM.fullmatch(memory_operand)
            if match is None:
                raise EncodeError(f'bad memory operand "{memory_operand}"', span_at(1))
            offset_token, base_token = match.groups()
            offset = immediate(
                offset_token,
                signed=True,
                line=line,
                span=_memory_subspan(span_at(1), match.start(1), offset_token),
            )
            return i_type(
                row.opcode,
                register(
                    base_token,
                    line,
                    _memory_subspan(span_at(1), match.start(2), base_token),
                ),
                register(ops[0], line, span_at(0)),
                offset,
            )

        if mnemonic == "lui":
            return i_type(
                row.opcode,
                0,
                register(ops[0], line, span_at(0)),
                immediate(ops[1], signed=False, line=line, span=span_at(1)),
            )

        signed = mnemonic in SIGNED_I
        return i_type(
            row.opcode,
            register(ops[1], line, span_at(1)),
            register(ops[0], line, span_at(0)),
            immediate(ops[2], signed, line, span_at(2)),
        )

    target = label_address(ops[0], program, line, span_at(0))
    next_address = address + 4
    if (target >> 28) != (next_address >> 28):
        raise EncodeError(
            f"jump target 0x{target:08x} is out of reach from 0x{next_address:08x}",
            span_at(0),
        )
    return j_type(row.opcode, target >> 2)


def pass2(program: Program) -> None:
    """Fill every instruction word. Errors are collected, never raised."""
    instructions = program.instructions
    index = 0

    while index < len(instructions):
        instruction = instructions[index]
        if instruction.word is not None:
            index += 1
            continue

        end = index + 1
        while (
            end < len(instructions)
            and instructions[end].line == instruction.line
            and instructions[end].mnemonic == instruction.mnemonic
            and instructions[end].operands == instruction.operands
            and instructions[end].word is None
        ):
            end += 1

        slots = instructions[index:end]
        direct = False
        source_mnemonic = instruction.mnemonic
        source_operands = instruction.operands
        source_spans = _source_spans(instruction)
        try:
            expanded = expand(instruction.mnemonic, instruction.operands, program.symbols)
            direct = expanded is None
            if direct:
                expanded = [(instruction.mnemonic, instruction.operands)]

            if len(expanded) != len(slots):
                raise EncodeError(
                    f"pass 1 reserved {len(slots)} words for {instruction.mnemonic}, "
                    f"expansion produced {len(expanded)}"
                )

            # Direct instructions keep source operand spans; pseudo expansions
            # report through the source operand named by the error, when known.
            # Encode rewrites slot text, so spans come from the saved copies.
            spans = source_spans if direct else None
            for slot, (mnemonic, operands) in zip(slots, expanded, strict=True):
                slot.word = encode(mnemonic, operands, slot.address, program, slot.line, spans)
                slot.text = f"{mnemonic} {operands}".strip()
                slot.mnemonic = mnemonic
                slot.operands = operands
        except (ValueError, RuntimeError) as exc:
            span = getattr(exc, "span", None)
            if span is None and not direct:
                span = _pseudo_span(exc, source_mnemonic, source_operands, source_spans)
            if span is None:
                span = _mnemonic_span(instruction)
            add_error(program, instruction.line, str(exc), span)
            for slot in slots:
                slot.word = 0

        index = end
