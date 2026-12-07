"""The MIPS language database for the editor.

Everything the editor shows (highlighting, completion, hover text and live
linting) is derived from this module, and this module reads the same tables
the assembler executes:

* :mod:`moth.isa` for the real instruction encodings,
* ``PseudoOps.txt`` (the MARS 4.5 pseudo-op definitions shipped with the
  engine) for the pseudo-instructions the engine can expand,
* :mod:`moth.registers` for the register file,
* :mod:`moth.syscalls` for the supported services,
* :mod:`moth.asm.pass1` for the directives.

The web editor imports a generated snapshot of :func:`language_info`
(``web/src/lib/isa.generated.json``). ``tests/test_language_info.py`` fails
when that snapshot drifts from the engine, and assembles a sample for every
entry, so the UI can never suggest an instruction the engine rejects.
"""

from __future__ import annotations

import argparse
import itertools
import json
import re
from pathlib import Path

from moth.asm import assemble
from moth.asm.pass2 import (
    HILO_R,
    LOAD_STORE,
    ONE_R,
    PAIR_R,
    SHIFT_V,
    SHIFTS,
    THREE_R,
)
from moth.asm.pseudo import (
    PSEUDO_OPS_FILE,
    pseudo_form_supported,
    supported_pseudo_mnemonics,
)
from moth.isa import BY_NAME, TABLE
from moth.registers import REGISTER_NAME_TO_NUMBER, REGISTER_NUMBER_TO_NAME
from moth.syscalls import SYSCALLS

REPO_ROOT = Path(__file__).resolve().parents[2]
GENERATED_JSON = REPO_ROOT / "web" / "src" / "lib" / "isa.generated.json"

# Short, accurate descriptions for the instructions the engine encodes.
# Tests check that this covers exactly the mnemonics in moth.isa.TABLE.
INSTRUCTION_DESCRIPTIONS = {
    "sll": "Shift left logical: $rd = $rt << shamt.",
    "srl": "Shift right logical: $rd = $rt >> shamt, filling with zero.",
    "sra": "Shift right arithmetic: $rd = $rt >> shamt, filling with the sign bit.",
    "sllv": "Shift left logical by a variable amount: $rd = $rt << $rs.",
    "jr": "Jump register: continue at the address in $rs.",
    "syscall": "System call: run the service number in $v0.",
    "break": "Breakpoint trap: the debugger stops with a Break instruction error.",
    "mfhi": "Move from HI: $rd = HI.",
    "mflo": "Move from LO: $rd = LO.",
    "mult": "Multiply signed: HI:LO = $rs x $rt.",
    "div": "Divide signed: LO = $rs / $rt, HI = $rs % $rt.",
    "mul": "Multiply: $rd = low 32 bits of $rs x $rt.",
    "add": "Add signed; traps on overflow.",
    "addu": "Add unsigned: no overflow trap.",
    "sub": "Subtract signed; traps on overflow.",
    "subu": "Subtract unsigned: no overflow trap.",
    "and": "Bitwise AND: $rd = $rs & $rt.",
    "or": "Bitwise OR: $rd = $rs | $rt.",
    "xor": "Bitwise XOR: $rd = $rs ^ $rt.",
    "nor": "Bitwise NOR: $rd = ~($rs | $rt).",
    "slt": "Set less than (signed): $rd = ($rs < $rt) ? 1 : 0.",
    "sltu": "Set less than (unsigned): $rd = ($rs < $rt) ? 1 : 0.",
    "bltz": "Branch to the label when $rs < 0.",
    "beq": "Branch to the label when $rs == $rt.",
    "bne": "Branch to the label when $rs != $rt.",
    "addi": "Add a sign-extended 16-bit immediate; traps on overflow.",
    "addiu": "Add a sign-extended 16-bit immediate; no overflow trap.",
    "slti": "Set $rt when $rs is less than the sign-extended immediate (signed).",
    "sltiu": "Set $rt when $rs is less than the sign-extended immediate (unsigned).",
    "andi": "Bitwise AND with a zero-extended 16-bit immediate.",
    "ori": "Bitwise OR with a zero-extended 16-bit immediate.",
    "xori": "Bitwise XOR with a zero-extended 16-bit immediate.",
    "lui": "Load upper immediate: $rt = imm << 16.",
    "lb": "Load a sign-extended byte from offset($rs) into $rt.",
    "lh": "Load a sign-extended halfword from offset($rs) into $rt.",
    "lw": "Load a word from offset($rs) into $rt.",
    "lbu": "Load a zero-extended byte from offset($rs) into $rt.",
    "lhu": "Load a zero-extended halfword from offset($rs) into $rt.",
    "sb": "Store the low byte of $rt at offset($rs).",
    "sh": "Store the low halfword of $rt at offset($rs).",
    "sw": "Store the word $rt at offset($rs).",
    "j": "Jump to the label (the target must be in the same 256 MB region).",
    "jal": "Jump to the label and store the return address in $ra.",
}

# Register descriptions by number. Aliases come from moth.registers.
REGISTER_DESCRIPTIONS = {
    0: "Constant zero: reads as 0, writes are ignored.",
    1: "Assembler temporary: reserved for pseudo-instruction expansion.",
    2: "Expression result and syscall return value.",
    3: "Expression result and syscall return value.",
    4: "First argument register (also the syscall argument).",
    5: "Second argument register.",
    6: "Third argument register.",
    7: "Fourth argument register.",
    28: "Global pointer.",
    29: "Stack pointer. Moth starts it at 0x7ffffffc.",
    30: "Frame pointer.",
    31: "Return address used by jal.",
}
for _number in range(8, 16):
    REGISTER_DESCRIPTIONS[_number] = "Temporary register (caller-saved)."
for _number in range(16, 24):
    REGISTER_DESCRIPTIONS[_number] = "Saved register (callee-saved)."
for _number in range(24, 26):
    REGISTER_DESCRIPTIONS[_number] = "Temporary register (caller-saved)."
for _number in range(26, 28):
    REGISTER_DESCRIPTIONS[_number] = "Kernel register: reserved by the operating system."

# Directives handled by pass 1. `.text`, `.data`, `.globl` and `.align` are
# processed before the data-directive branch, so they are listed explicitly.
DIRECTIVE_INFO = [
    {
        "name": ".text",
        "arguments": "",
        "section": "any",
        "description": "Start the text (code) segment. Instructions must be inside .text.",
    },
    {
        "name": ".data",
        "arguments": "",
        "section": "any",
        "description": (
            "Start the data segment. .word, .byte, .space and .asciiz must be inside .data."
        ),
    },
    {
        "name": ".globl",
        "arguments": "label",
        "section": "any",
        "description": "Declare a label as global. Accepted for MARS compatibility.",
    },
    {
        "name": ".align",
        "arguments": "n",
        "section": ".data",
        "description": (
            "Align the data segment to 2^n bytes. .align 0 disables automatic .word alignment."
        ),
    },
    {
        "name": ".word",
        "arguments": "value[, ...]",
        "section": ".data",
        "description": "Store 32-bit words. Values may be integers or label addresses.",
    },
    {
        "name": ".byte",
        "arguments": "value[, ...]",
        "section": ".data",
        "description": "Store 8-bit bytes (-128 to 255).",
    },
    {
        "name": ".space",
        "arguments": "n",
        "section": ".data",
        "description": "Reserve n zero-filled bytes (maximum 4 MiB).",
    },
    {
        "name": ".asciiz",
        "arguments": '"text"',
        "section": ".data",
        "description": (
            "Store a null-terminated string. Non-ASCII characters keep their low byte, like MARS."
        ),
    },
]

SYSCALL_DESCRIPTIONS = {
    1: "Print the integer in $a0.",
    4: "Print the null-terminated string at the address in $a0.",
    5: "Read an integer into $v0.",
    8: "Read a string into the buffer at $a0, at most $a1 bytes including the null.",
    10: "Exit the program.",
    11: "Print the character in $a0.",
    12: "Read a character into $v0.",
    17: "Exit the program (exit2).",
}

_SAMPLE_VALUES = {
    "$rd": "$t0",
    "$rs": "$t1",
    "$rt": "$t2",
    "shamt": "1",
    "imm": "1",
    "offset": "0",
    "label": "target",
}
_SAMPLE_RE = re.compile(r"\$rd|\$rs|\$rt|shamt|imm|offset|label")
_SNIPPET_RE = re.compile(r"\$rd|\$rs|\$rt|shamt|imm|offset|label")


def _real_syntax(row) -> str:
    """Operand template for one encoded instruction, taken from pass 2's groups."""
    mnemonic = row.mnemonic
    if mnemonic in {"syscall", "break"}:
        return ""
    if mnemonic in SHIFTS:
        return "$rd, $rt, shamt"
    if mnemonic in SHIFT_V:
        return "$rd, $rt, $rs"
    if mnemonic in ONE_R:
        return "$rs"
    if mnemonic in HILO_R:
        return "$rd"
    if mnemonic in PAIR_R:
        return "$rs, $rt"
    if mnemonic in THREE_R:
        return "$rd, $rs, $rt"
    if row.fmt == "R":
        return "?"
    if mnemonic == "bltz":
        return "$rs, label"
    if mnemonic in {"beq", "bne"}:
        return "$rs, $rt, label"
    if mnemonic in LOAD_STORE:
        return "$rt, offset($rs)"
    if mnemonic == "lui":
        return "$rt, imm"
    if row.fmt == "J":
        return "label"
    return "$rt, $rs, imm"


def _real_snippet(syntax: str) -> str:
    """Turn an operand template into a Monaco snippet with tab stops."""
    if not syntax:
        return ""
    counter = itertools.count(1)

    def replace(match: re.Match[str]) -> str:
        token = match.group(0)
        default = {"shamt": "0", "imm": "0", "offset": "0"}.get(token, token)
        return "${" + str(next(counter)) + ":" + default.replace("$", "\\$") + "}"

    return _SNIPPET_RE.sub(replace, syntax)


def _split_operands(text: str) -> list[str]:
    """Split comma-separated operands while keeping parentheses together."""
    parts = []
    depth = 0
    current = []
    for char in text:
        if char == "(":
            depth += 1
        elif char == ")":
            depth = max(0, depth - 1)
        if char == "," and depth == 0:
            parts.append("".join(current).strip())
            current = []
        else:
            current.append(char)
    if current:
        parts.append("".join(current).strip())
    return [part for part in parts if part]


def _pseudo_snippet(signature: str) -> str:
    """Turn a MARS example signature into a snippet with one stop per operand."""
    mnemonic, _, operands = signature.partition(" ")
    if not operands:
        return mnemonic
    stops = [
        "${" + str(index) + ":" + part.replace("$", "\\$") + "}"
        for index, part in enumerate(_split_operands(operands), 1)
    ]
    return f"{mnemonic} " + ", ".join(stops)


def _read_pseudo_ops() -> dict[str, list[dict]]:
    """Read the supported MARS pseudo-ops from PseudoOps.txt.

    Only mnemonics the engine can expand (``_RULES``) are kept, so an entry
    here is guaranteed to assemble.
    """
    supported = supported_pseudo_mnemonics()
    forms: dict[str, list[dict]] = {}

    for line in PSEUDO_OPS_FILE.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        cells = line.split("\t")
        source = cells[0].strip()
        if not source:
            continue
        mnemonic = source.split(" ", 1)[0].lower()
        if mnemonic not in supported or not pseudo_form_supported(source):
            continue
        description = ""
        for cell in cells[1:]:
            cell = cell.strip()
            if cell.startswith("#"):
                description = cell[1:].strip()
                break
        normalized = re.sub(r"\s*,\s*", ", ", source)
        bucket = forms.setdefault(mnemonic, [])
        if not any(item["syntax"] == normalized for item in bucket):
            bucket.append({"syntax": normalized, "description": description})

    return forms


def _preferred_form(forms: list[dict]) -> dict:
    """Pick the form to insert from completion: label forms first, then small immediates."""
    for form in forms:
        syntax = form["syntax"]
        operands = syntax.partition(" ")[2]
        if "label" in syntax and "100000" not in syntax and "(" not in operands:
            return form
    for form in forms:
        if "label" in form["syntax"] and "100000" not in form["syntax"]:
            return form
    for form in forms:
        if form["syntax"].rstrip().endswith(", 100"):
            return form
    for form in forms:
        if "100000" not in form["syntax"]:
            return form
    return forms[0]


def language_info() -> dict:
    """Return the complete, JSON-serialisable language database."""
    pseudo_forms = _read_pseudo_ops()

    instructions = []
    for row in sorted(TABLE, key=lambda item: item.mnemonic):
        syntax = _real_syntax(row)
        entry = {
            "mnemonic": row.mnemonic,
            "format": row.fmt,
            "opcode": row.opcode,
            "funct": row.funct,
            "syntax": syntax,
            "snippet": _real_snippet(syntax),
            "description": INSTRUCTION_DESCRIPTIONS[row.mnemonic],
            "pseudoForms": pseudo_forms.get(row.mnemonic, []),
        }
        instructions.append(entry)

    pseudo_instructions = []
    for mnemonic in sorted(set(pseudo_forms) - set(BY_NAME)):
        forms = pseudo_forms[mnemonic]
        preferred = _preferred_form(forms)
        pseudo_instructions.append(
            {
                "mnemonic": mnemonic,
                "forms": forms,
                "snippet": _pseudo_snippet(preferred["syntax"]),
                "description": preferred["description"],
            }
        )
    pseudo_instructions.append(
        {
            "mnemonic": "nop",
            "forms": [{"syntax": "nop", "description": "No operation."}],
            "snippet": "nop",
            "description": "No operation: expands to sll $zero, $zero, 0.",
        }
    )
    pseudo_instructions.sort(key=lambda item: item["mnemonic"])

    registers = []
    for number in range(32):
        name = REGISTER_NUMBER_TO_NAME[number]
        aliases = sorted(
            alias
            for alias, value in REGISTER_NAME_TO_NUMBER.items()
            if value == number and alias != name
        )
        registers.append(
            {
                "name": name,
                "number": number,
                "aliases": aliases,
                "description": REGISTER_DESCRIPTIONS[number],
            }
        )

    syscalls = [
        {"service": service, "description": SYSCALL_DESCRIPTIONS[service]}
        for service in sorted(SYSCALLS)
    ]

    return {
        "version": 1,
        "source": "moth.isa + moth.asm.PseudoOps.txt (MARS 4.5) + moth.registers + moth.syscalls",
        "instructions": instructions,
        "pseudoInstructions": pseudo_instructions,
        "directives": DIRECTIVE_INFO,
        "registers": registers,
        "syscalls": syscalls,
    }


def lint_source(source: str) -> list[dict]:
    """Assemble ``source`` and return the engine's diagnostics.

    This runs the real assembler, so the editor and the Run command can never
    disagree about whether a program is valid.
    """
    try:
        program = assemble(source)
    except Exception as exc:  # defensive: the engine collects errors normally
        return [{"line": 1, "column": 1, "message": str(exc)}]
    return [
        {"line": error.line, "column": error.column, "message": error.message}
        for error in program.errors
    ]


def render_json() -> str:
    """The exact bytes written to the generated web snapshot."""
    return json.dumps(language_info(), indent=2, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Moth MIPS language database")
    parser.add_argument(
        "--write",
        nargs="?",
        const=str(GENERATED_JSON),
        metavar="PATH",
        help="write the generated JSON snapshot (default: web/src/lib/isa.generated.json)",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="exit non-zero when the generated snapshot is stale",
    )
    args = parser.parse_args(argv)

    text = render_json()
    if args.check:
        current = GENERATED_JSON.read_text(encoding="utf-8")
        if current != text:
            print("isa.generated.json is stale; run: python -m moth.language --write")
            return 1
        return 0
    if args.write:
        target = Path(args.write)
        target.write_text(text, encoding="utf-8", newline="\n")
        print(f"wrote {target}")
        return 0
    print(text, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
