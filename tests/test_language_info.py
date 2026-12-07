"""The editor language database must match the assembler exactly.

The web editor imports ``web/src/lib/isa.generated.json``, which is generated
from this module. These tests fail when the snapshot drifts, and they assemble
a sample for every instruction and pseudo-op the UI offers, so completion can
never suggest something the engine rejects.
"""

from __future__ import annotations

import json
import re

import pytest

from moth.asm import assemble
from moth.asm.pseudo import supported_pseudo_mnemonics
from moth.isa import BY_NAME, TABLE
from moth.language import (
    GENERATED_JSON,
    INSTRUCTION_DESCRIPTIONS,
    REGISTER_DESCRIPTIONS,
    SYSCALL_DESCRIPTIONS,
    language_info,
    lint_source,
    render_json,
)
from moth.registers import REGISTER_NAME_TO_NUMBER, REGISTER_NUMBER_TO_NAME
from moth.syscalls import SYSCALLS

INFO = language_info()

SAMPLE = {
    "$rd": "$t0",
    "$rs": "$t1",
    "$rt": "$t2",
    "shamt": "1",
    "imm": "1",
    "offset": "0",
    "label": "target",
}
SAMPLE_RE = re.compile(r"\$rd|\$rs|\$rt|shamt|imm|offset|label")


def sample_line(syntax: str) -> str:
    return SAMPLE_RE.sub(lambda match: SAMPLE[match.group(0)], syntax)


def assemble_snippet(line: str):
    source = f".text\nmain:\n{line}\nlabel:\nnop\ntarget:\nnop\n"
    return assemble(source).errors


def test_generated_snapshot_is_current():
    assert GENERATED_JSON.read_text(encoding="utf-8") == render_json()


def test_instruction_table_matches_engine():
    assert {entry["mnemonic"] for entry in INFO["instructions"]} == set(BY_NAME)
    assert len(INFO["instructions"]) == len(TABLE)
    for entry in INFO["instructions"]:
        row = BY_NAME[entry["mnemonic"]]
        assert entry["format"] == row.fmt
        assert entry["opcode"] == row.opcode
        assert entry["funct"] == row.funct
        assert entry["syntax"] != "?", entry["mnemonic"]


def test_pseudo_instructions_match_engine():
    expected = (supported_pseudo_mnemonics() - set(BY_NAME)) | {"nop"}
    assert {entry["mnemonic"] for entry in INFO["pseudoInstructions"]} == expected


def test_unsupported_instructions_are_not_offered():
    # These are common MIPS mnemonics that Moth does not implement. The old
    # hand-written list suggested them; the generated database must not.
    offered = {entry["mnemonic"] for entry in INFO["instructions"]}
    offered |= {entry["mnemonic"] for entry in INFO["pseudoInstructions"]}
    for mnemonic in (
        "multu",
        "divu",
        "srlv",
        "srav",
        "mthi",
        "mtlo",
        "bgtz",
        "blez",
        "bgez",
        "jalr",
    ):
        assert mnemonic not in offered


def test_directives_match_pass1():
    names = {entry["name"] for entry in INFO["directives"]}
    assert names == {
        ".text",
        ".data",
        ".globl",
        ".align",
        ".word",
        ".byte",
        ".space",
        ".asciiz",
    }


def test_registers_match_engine():
    entries = INFO["registers"]
    assert len(entries) == 32
    assert {entry["name"] for entry in entries} == set(REGISTER_NUMBER_TO_NAME.values())
    for entry in entries:
        number = entry["number"]
        assert REGISTER_NAME_TO_NUMBER[entry["name"]] == number
        for alias in entry["aliases"]:
            assert REGISTER_NAME_TO_NUMBER[alias] == number
    assert REGISTER_DESCRIPTIONS.keys() == set(range(32))


def test_syscalls_match_engine():
    assert [entry["service"] for entry in INFO["syscalls"]] == sorted(SYSCALLS)
    assert SYSCALL_DESCRIPTIONS.keys() == set(SYSCALLS)


def test_descriptions_cover_every_instruction():
    assert INSTRUCTION_DESCRIPTIONS.keys() == set(BY_NAME)


@pytest.mark.parametrize("entry", INFO["instructions"], ids=lambda entry: entry["mnemonic"])
def test_every_instruction_sample_assembles(entry):
    line = entry["mnemonic"]
    if entry["syntax"]:
        line += " " + sample_line(entry["syntax"])
    assert assemble_snippet(line) == []


@pytest.mark.parametrize(
    "mnemonic,form",
    [(entry["mnemonic"], form) for entry in INFO["pseudoInstructions"] for form in entry["forms"]],
    ids=lambda value: value["syntax"] if isinstance(value, dict) else value,
)
def test_every_pseudo_form_assembles(mnemonic, form):
    assert assemble_snippet(form["syntax"]) == []


def test_lint_uses_the_engine():
    assert lint_source("") == []
    errors = lint_source(".text\nmain:\naddiu $t0, $t1\n")
    assert [(error["line"], error["message"]) for error in errors] == [
        (3, "expected 3 operands for addiu, got 2")
    ]


def test_snapshot_is_valid_json():
    data = json.loads(GENERATED_JSON.read_text(encoding="utf-8"))
    assert data == INFO
