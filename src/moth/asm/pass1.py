import ast
import re

from ..model import Error, Instruction, Program
from .line import Line, split_operands_with_offsets
from .pseudo import word_count

TEXT_START = 0x00400000
DATA_START = 0x10010000

MAX_ALIGN = 16
MAX_SPACE = 4 * 1024 * 1024
LABEL_PATTERN = re.compile(r"[A-Za-z_.$][A-Za-z0-9_.$]*")
DATA_DIRECTIVES = {".word", ".byte", ".space", ".asciiz"}


def _label_span(line: Line) -> tuple[int, int] | None:
    if line.label_column is None:
        return None
    return (line.label_column, max(1, line.label_length))


def _mnemonic_span(line: Line) -> tuple[int, int] | None:
    if line.mnemonic_column is None:
        return None
    return (line.mnemonic_column, max(1, line.mnemonic_length))


def _operands_span(line: Line) -> tuple[int, int] | None:
    """Span of the whole operands text, falling back to the mnemonic."""
    if line.operands and line.operands_column is not None:
        return (line.operands_column, max(1, len(line.operands)))
    return _mnemonic_span(line)


def _operand_span(line: Line, index: int) -> tuple[int, int] | None:
    """Span of the index-th operand, falling back to the whole operands."""
    if line.operands_column is None or index >= len(line.operand_spans):
        return _operands_span(line)
    offset, length = line.operand_spans[index]
    return (line.operands_column + offset, max(1, length))


def add_error(
    errors: list[Error],
    line: Line,
    message: str,
    span: tuple[int, int] | None = None,
) -> None:
    """Add an error at a token span; defaults to the mnemonic, then the label."""
    if span is None:
        span = _mnemonic_span(line) or _label_span(line) or (1, 1)
    errors.append(
        Error(
            line=line.line_number,
            column=max(1, span[0]),
            message=message,
            length=max(1, span[1]),
        )
    )


def split_operands(operands: str) -> list[str]:
    """Split comma-separated operands while respecting quoted strings."""
    return [text for text, _offset, _length in split_operands_with_offsets(operands)]


def parse_integer(value: str) -> int:
    """Parse a decimal, hexadecimal, binary or character literal. Leading zeros mean decimal."""
    text = value.strip()
    if len(text) >= 3 and text[0] == "'" and text[-1] == "'":
        try:
            char = ast.literal_eval(text)
        except (ValueError, SyntaxError):
            char = None
        if isinstance(char, str) and len(char) == 1:
            return ord(char)
    if re.fullmatch(r"0[0-9]+", text):
        return int(text, 10)
    return int(text, 0)


def get_instruction_size(line: Line) -> int:
    """Return the number of machine words occupied by an instruction."""
    return word_count(line.mnemonic.lower(), line.operands)


def store_bytes(
    data: dict[int, int],
    address: int,
    value: int,
    size: int,
) -> None:
    """Store an integer as bytes using little-endian byte order."""

    value &= (1 << (size * 8)) - 1

    for offset in range(size):
        data[address + offset] = (value >> (offset * 8)) & 0xFF


def process_word(
    line: Line,
    data_address: int,
    data: dict[int, int],
    errors: list[Error],
    fixups: list[tuple[int, str, int, tuple[int, int]]],
) -> int:
    """Process .word and return the updated data address."""

    values = split_operands(line.operands)

    if not values:
        add_error(errors, line, ".word requires at least one value")
        return data_address

    for index, value in enumerate(values):
        try:
            number = parse_integer(value)
        except ValueError:
            if LABEL_PATTERN.fullmatch(value.strip()) is None:
                add_error(errors, line, f"Invalid .word value: {value}", _operand_span(line, index))
                continue
            # Forward labels are not in symbols yet, so store the value later.
            span = _operand_span(line, index) or (1, 1)
            fixups.append((data_address, value.strip(), line.line_number, span))
            data_address += 4
            continue

        if not -(2**31) <= number <= (2**32 - 1):
            add_error(
                errors, line, f".word value out of range: {value}", _operand_span(line, index)
            )
            continue

        store_bytes(data, data_address, number, 4)
        data_address += 4

    return data_address


def process_byte(
    line: Line,
    data_address: int,
    data: dict[int, int],
    errors: list[Error],
) -> int:
    """Process .byte and return the updated data address."""

    values = split_operands(line.operands)

    if not values:
        add_error(errors, line, ".byte requires at least one value")
        return data_address

    for index, value in enumerate(values):
        try:
            number = parse_integer(value)
        except ValueError:
            add_error(errors, line, f"Invalid .byte value: {value}", _operand_span(line, index))
            continue

        if not -128 <= number <= 255:
            add_error(
                errors, line, f".byte value out of range: {value}", _operand_span(line, index)
            )
            continue

        data[data_address] = number & 0xFF
        data_address += 1

    return data_address


def process_space(
    line: Line,
    data_address: int,
    data: dict[int, int],
    errors: list[Error],
) -> int:
    """Process .space and reserve zero-filled bytes."""

    try:
        size = parse_integer(line.operands)
    except ValueError:
        add_error(errors, line, "Invalid .space size", _operands_span(line))
        return data_address

    if not 0 <= size <= MAX_SPACE:
        add_error(errors, line, f".space size must be 0 to {MAX_SPACE}", _operands_span(line))
        return data_address

    # Reserve only: sparse memory reads unwritten addresses back as 0, so
    # storing every zero byte would bloat program.data (and every snapshot).
    return data_address + size


def process_asciiz(
    line: Line,
    data_address: int,
    data: dict[int, int],
    errors: list[Error],
) -> int:
    """Process .asciiz and append a null terminator."""

    text = line.operands.strip()

    try:
        value = ast.literal_eval(text)

        if not text.startswith('"') or not isinstance(value, str):
            raise ValueError

    except (ValueError, SyntaxError):
        add_error(errors, line, "Invalid .asciiz string", _operands_span(line))
        return data_address

    # One byte per character (MARS-style). Characters outside Latin-1 have no
    # single-byte form, so refuse them instead of silently truncating.
    try:
        encoded = value.encode("latin-1") + b"\x00"
    except UnicodeEncodeError:
        add_error(
            errors, line, "Invalid .asciiz string: character outside Latin-1", _operands_span(line)
        )
        return data_address

    for byte in encoded:
        data[data_address] = byte
        data_address += 1

    return data_address


def align_address(
    address: int,
    exponent: int,
) -> int:
    """Align an address to a multiple of 2**exponent."""

    alignment = 1 << exponent

    return (address + alignment - 1) & ~(alignment - 1)


def pass1(lines: list[Line]) -> Program:
    """Perform the first pass of the assembler."""

    # Initial memory addresses
    text_address = TEXT_START
    data_address = DATA_START

    # Current section
    current_section = "text"

    # Program components
    instructions: list[Instruction] = []
    symbols: dict[str, int] = {}
    errors: list[Error] = []
    data: dict[int, int] = {}
    reservations: list[tuple[int, int]] = []

    # Labels still waiting for an address
    pending: list[str] = []
    seen: set[str] = set()
    first_seen: dict[str, int] = {}
    auto_align = True
    fixups: list[tuple[int, str, int, tuple[int, int]]] = []

    def place_labels() -> None:
        address = text_address if current_section == "text" else data_address

        for label in pending:
            symbols[label] = address

        pending.clear()

    # Process source lines
    for line in lines:
        mnemonic = line.mnemonic.lower() if line.mnemonic is not None else None

        # Skip empty lines and comment-only lines
        if mnemonic is None and line.label is None:
            continue

        if line.label is not None:
            if not LABEL_PATTERN.fullmatch(line.label):
                add_error(errors, line, f'Invalid label: "{line.label}"', _label_span(line))

            elif line.label in seen:
                add_error(
                    errors,
                    line,
                    f"Duplicate label: {line.label} "
                    f"(first defined on line {first_seen[line.label]})",
                    _label_span(line),
                )

            else:
                seen.add(line.label)
                first_seen[line.label] = line.line_number
                pending.append(line.label)

        # A label without an instruction is valid
        if mnemonic is None:
            continue

        if mnemonic.endswith(":"):
            add_error(errors, line, "Only one label is allowed per line", _mnemonic_span(line))
            continue

        # Handle section directives
        if mnemonic in {".text", ".data"}:
            if line.operands:
                add_error(errors, line, f"Unexpected operands for {mnemonic}", _operands_span(line))
            # Labels written before the switch stay in the old section.
            place_labels()
            current_section = mnemonic[1:]
            auto_align = True
            continue

        if mnemonic == ".globl":
            continue

        # Handle alignment
        if mnemonic == ".align":
            try:
                exponent = parse_integer(line.operands)
            except ValueError:
                add_error(errors, line, "Invalid .align exponent", _operands_span(line))
                continue

            if not 0 <= exponent <= MAX_ALIGN:
                add_error(
                    errors,
                    line,
                    f".align exponent must be 0 to {MAX_ALIGN}",
                    _operands_span(line),
                )
                continue

            if current_section == "text":
                add_error(
                    errors,
                    line,
                    '".align" directive cannot appear in text segment',
                    _mnemonic_span(line),
                )
                continue

            # ".align 0" turns off automatic .word alignment, as in MARS.
            if exponent == 0:
                auto_align = False
                continue

            new_address = align_address(
                data_address,
                exponent,
            )

            # Fill alignment padding with zeros
            for address in range(data_address, new_address):
                data[address] = 0

            data_address = new_address

            continue

        # Handle data directives
        if mnemonic in DATA_DIRECTIVES:
            if current_section != "data":
                add_error(
                    errors,
                    line,
                    f"{mnemonic} must be used inside .data",
                    _mnemonic_span(line),
                )
                continue

            if mnemonic == ".word" and auto_align:
                new_address = align_address(data_address, 2)

                for address in range(data_address, new_address):
                    data[address] = 0

                data_address = new_address

            place_labels()

            if mnemonic == ".word":
                data_address = process_word(
                    line,
                    data_address,
                    data,
                    errors,
                    fixups,
                )

            elif mnemonic == ".byte":
                data_address = process_byte(
                    line,
                    data_address,
                    data,
                    errors,
                )

            elif mnemonic == ".space":
                space_start = data_address
                data_address = process_space(
                    line,
                    data_address,
                    data,
                    errors,
                )
                if data_address > space_start:
                    reservations.append((space_start, data_address - space_start))

            elif mnemonic == ".asciiz":
                data_address = process_asciiz(
                    line,
                    data_address,
                    data,
                    errors,
                )

            continue

        if mnemonic.startswith("."):
            add_error(errors, line, f'Unknown directive "{line.mnemonic}"', _mnemonic_span(line))
            continue

        # Instructions are only valid in the text section
        if current_section != "text":
            add_error(
                errors,
                line,
                "Instructions must be inside .text",
                _mnemonic_span(line),
            )
            continue

        place_labels()

        # Calculate instruction size
        size = get_instruction_size(line)

        # One record per word, so pass 2 can fill each word in place.
        for offset in range(size):
            instructions.append(
                Instruction(
                    address=text_address + offset * 4,
                    line=line.line_number,
                    text=line.text,
                    mnemonic=line.mnemonic,
                    operands=line.operands,
                    word=None,
                    mnemonic_column=line.mnemonic_column,
                    mnemonic_length=line.mnemonic_length,
                    operands_column=line.operands_column,
                    operand_spans=line.operand_spans,
                )
            )

        text_address += size * 4

    # Labels at the end of the file
    place_labels()

    # Resolve .word values that named a label.
    for address, label, line_number, span in fixups:
        value = symbols.get(label)
        if value is None:
            errors.append(
                Error(
                    line=line_number,
                    column=max(1, span[0]),
                    message=f'undefined label "{label}"',
                    length=max(1, span[1]),
                )
            )
            continue
        store_bytes(data, address, value, 4)

    # Return the assembled program structure
    return Program(
        instructions=instructions,
        symbols=symbols,
        errors=errors,
        data=data,
        reservations=reservations,
    )
