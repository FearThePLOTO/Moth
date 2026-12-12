from dataclasses import dataclass


@dataclass
class Line:
    line_number: int
    text: str
    label: str | None
    mnemonic: str | None
    operands: str
    comment: str | None
    # Source spans (1-based column, length in characters) so diagnostics can
    # point at the offending token instead of the whole line. Operand spans
    # are (offset, length) pairs relative to the operands string, aligned
    # with split_operands_with_offsets(operands).
    label_column: int | None = None
    label_length: int = 1
    mnemonic_column: int | None = None
    mnemonic_length: int = 1
    operands_column: int | None = None
    operand_spans: tuple[tuple[int, int], ...] = ()


def remove_comment(text: str) -> tuple[str, str | None]:
    """Separate assembly code from its comment."""
    quote = None
    escaped = False

    for index, char in enumerate(text):
        if escaped:
            escaped = False
            continue

        if char == "\\" and quote:
            escaped = True
            continue

        if quote:
            if char == quote:
                quote = None

        elif char in "\"'":
            quote = char

        elif char == "#":
            code = text[:index]
            comment = text[index + 1 :]
            return code, comment.strip()

    return text, None


def extract_label(code: str) -> tuple[str | None, str]:
    """Extract an optional label from the beginning of a line."""
    code = code.strip()

    # A colon after the first quote belongs to a string or char literal.
    head = code.split('"', 1)[0].split("'", 1)[0]

    if ":" not in head:
        return None, code

    label, remaining = code.split(":", 1)

    return label.strip(), remaining.strip()


def extract_instruction(code: str) -> tuple[str | None, str]:
    """Extract the mnemonic and operands."""
    code = code.strip()

    if not code:
        return None, ""

    parts = code.split(maxsplit=1)

    mnemonic = parts[0].lower()
    operands = parts[1] if len(parts) > 1 else ""

    return mnemonic, operands


def split_operands_with_offsets(operands: str) -> list[tuple[str, int, int]]:
    """Split operands like ``pass1.split_operands``, keeping each offset.

    Returns ``(text, offset, length)`` triples where offset and length are
    relative to the operands string and text is the stripped operand.
    """
    result: list[tuple[str, int, int]] = []
    segment_start = 0
    quote: str | None = None
    escaped = False

    def append_segment(end: int) -> None:
        segment = operands[segment_start:end]
        text = segment.strip()
        offset = segment_start + (len(segment) - len(segment.lstrip()))
        result.append((text, offset, len(text)))

    for index, char in enumerate(operands):
        if escaped:
            escaped = False
            continue

        if quote is not None:
            if char == "\\":
                escaped = True
                continue
            if char == quote:
                quote = None
            continue

        if char in "\"'":
            quote = char
            continue

        if char == ",":
            append_segment(index)
            segment_start = index + 1

    # Keep an empty last item so that "1," is reported as an error.
    if operands.strip():
        append_segment(len(operands))

    return result


def _skip_whitespace(code: str, start: int, end: int) -> int:
    while start < end and code[start].isspace():
        start += 1
    return start


def _trim_end(code: str, end: int) -> int:
    while end > 0 and code[end - 1].isspace():
        end -= 1
    return end


def parse_line(text: str, line_number: int) -> Line:
    """Parse one assembly source line, recording token positions."""
    code, comment = remove_comment(text)

    effective_end = _trim_end(code, len(code))
    start = _skip_whitespace(code, 0, len(code))

    label: str | None = None
    label_column: int | None = None
    label_length = 1
    rest_start = 0

    # A colon before the first quote ends a label; a colon inside a string
    # or char literal does not.
    head_end = len(code)
    for quote_char in ('"', "'"):
        quote_index = code.find(quote_char, start)
        if quote_index != -1:
            head_end = min(head_end, quote_index)

    colon = code.find(":", start, head_end)
    if colon != -1:
        label = code[start:colon].strip()
        label_column = start + 1 if label else colon + 1
        label_length = len(label) if label else 1
        rest_start = colon + 1

    mnemonic_start = _skip_whitespace(code, rest_start, effective_end)

    if mnemonic_start >= effective_end:
        return Line(
            line_number=line_number,
            text=text,
            label=label,
            mnemonic=None,
            operands="",
            comment=comment,
            label_column=label_column,
            label_length=label_length,
        )

    mnemonic_end = mnemonic_start
    while mnemonic_end < effective_end and not code[mnemonic_end].isspace():
        mnemonic_end += 1

    operands_start = _skip_whitespace(code, mnemonic_end, effective_end)
    if operands_start >= effective_end:
        operands = ""
        operands_column = None
        operand_spans: tuple[tuple[int, int], ...] = ()
    else:
        operands = code[operands_start:effective_end]
        operands_column = operands_start + 1
        operand_spans = tuple(
            (offset, length) for _text, offset, length in split_operands_with_offsets(operands)
        )

    return Line(
        line_number=line_number,
        text=text,
        label=label,
        mnemonic=code[mnemonic_start:mnemonic_end].lower(),
        operands=operands,
        comment=comment,
        label_column=label_column,
        label_length=label_length,
        mnemonic_column=mnemonic_start + 1,
        mnemonic_length=mnemonic_end - mnemonic_start,
        operands_column=operands_column,
        operand_spans=operand_spans,
    )


def parse_lines(source: str) -> list[Line]:
    """Parse all lines in an assembly source string."""
    lines = []

    source = source.removeprefix("\ufeff")
    rows = source.split("\n")

    # A final newline does not start another line.
    if rows[-1] == "":
        rows.pop()

    for line_number, text in enumerate(rows, start=1):
        line = parse_line(text.removesuffix("\r"), line_number)
        lines.append(line)

    return lines
