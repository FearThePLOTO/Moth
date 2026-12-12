"""Diagnostics must point at the offending token, not at column 1.

These tests pin the spans the editor relies on: pass 1 tokens, pass 2
operands, pseudo expansions, and the runtimeError carried by desktop
snapshots. Every case asserts that slicing the source line with the
reported column/length lands exactly on the bad token.
"""

import json
import time

import pytest

from moth.asm.line import parse_line
from moth.desktop import MothApi
from moth.language import lint_source


def _segment(source: str, error: dict) -> str:
    line = source.split("\n")[error["line"] - 1]
    return line[error["column"] - 1 : error["column"] - 1 + error["length"]]


def _only_error(source: str, needle: str) -> dict:
    hits = [e for e in lint_source(source) if needle in e["message"]]
    assert len(hits) == 1, hits
    return hits[0]


def test_parse_line_records_token_spans():
    line = parse_line("    add $t0, $t1, $invalid", 3)
    assert (line.mnemonic, line.mnemonic_column, line.mnemonic_length) == ("add", 5, 3)
    assert line.operands_column == 9
    assert line.operand_spans == ((0, 3), (5, 3), (10, 8))

    line = parse_line("main: add $t0, $t1, $t2 # ok", 2)
    assert (line.label, line.label_column, line.label_length) == ("main", 1, 4)
    assert (line.mnemonic_column, line.mnemonic_length) == (7, 3)
    assert line.comment == "ok"


PASS1_CASES = [
    (".text\n1invalid:\n    nop\n", "Invalid label", "1invalid"),
    ("a: b: nop\n", "Only one label", "b:"),
    (".text\n.bogus 1\n", "Unknown directive", ".bogus"),
    (".text\n.word 1\n", "must be used inside .data", ".word"),
    (".text\n.align 2\nnop\n", "cannot appear in text", ".align"),
    ('.data\n.word 1, "x", 3\n', "Invalid .word value", '"x"'),
    (".data\n.word 9999999999\n", ".word value out of range", "9999999999"),
    (".data\n.word\n", ".word requires", ".word"),
    (".data\n.byte 1, nope\n", "Invalid .byte value", "nope"),
    (".data\n.byte 1, 999\n", ".byte value out of range", "999"),
    (".data\n.space abc\n", "Invalid .space size", "abc"),
    (".data\n.space -1\n", ".space size must be", "-1"),
    ('.data\n.asciiz "Hello\n', "Invalid .asciiz string", '"Hello'),
    (".data\n.align x\n", "Invalid .align exponent", "x"),
    (".data\n.align 99\n", ".align exponent must be", "99"),
    (".data\nadd $t0, $t1, $t2\n", "inside .text", "add"),
    (".data\n.word missing\n", 'undefined label "missing"', "missing"),
]


@pytest.mark.parametrize(
    ("source", "needle", "segment"),
    PASS1_CASES,
    ids=[case[1] for case in PASS1_CASES],
)
def test_pass1_errors_point_at_the_token(source, needle, segment):
    assert _segment(source, _only_error(source, needle)) == segment


def test_duplicate_label_points_at_second_and_names_first_line():
    source = "main:\n    nop\nmain:\n    nop\n"
    error = _only_error(source, "Duplicate label")
    assert error["line"] == 3
    assert _segment(source, error) == "main"
    assert "first defined on line 1" in error["message"]


def test_pass1_duplicate_bad_tokens_land_on_their_own_occurrence():
    source = ".data\n.word 9999999999, 9999999999\n"
    hits = [e for e in lint_source(source) if "out of range" in e["message"]]
    assert len(hits) == 2
    assert hits[0]["column"] < hits[1]["column"]
    assert all(_segment(source, e) == "9999999999" for e in hits)


def test_pass1_keeps_collecting_errors():
    source = '.data\n.word "x"\n.byte nope\n.space abc\n'
    assert [e["line"] for e in lint_source(source)] == [2, 3, 4]


@pytest.mark.parametrize("directive", [".data", ".text"])
def test_segment_directive_with_operands_is_an_error(directive):
    other = ".text" if directive == ".data" else ".data"
    source = f"{directive} junk\n{other}\nmain:\n    nop\n"
    error = _only_error(source, f"Unexpected operands for {directive}")
    assert _segment(source, error) == "junk"


P = ".text\nmain:\n"
PASS2_CASES = [
    (P + "add $t0, $t1, $invalid\n", "bad register", "$invalid"),
    (P + "mfhi $bad\n", "bad register", "$bad"),
    (P + "jr $bad\n", "bad register", "$bad"),
    (P + "lui $t0, 99999\n", "does not fit in 16 bits", "99999"),
    (P + "addi $t0, $t1, abc\n", "is not a number", "abc"),
    (P + "beq $t0, $t1, missing\n", 'undefined label "missing"', "missing"),
    (P + "beq $t0, $t1, 99999\n", "branch target is", "99999"),
    (P + "beq $bad, $t1, main\n", "bad register", "$bad"),
    (P + "bltz $t0, missing\n", 'undefined label "missing"', "missing"),
    (P + "sll $t0, $t1, 32\n", "shift amount 32", "32"),
    (P + "sll $t0, $t1, $t2\n", "invalid literal", "$t2"),
    (P + "lw $t0, $sp\n", "bad memory operand", "$sp"),
    (P + "lw $t0, 9999999999($sp)\n", "does not fit in 16 bits", "9999999999"),
    (P + "lw $t0, 4($bad)\n", "bad register", "$bad"),
    (P + "j missing\n", 'undefined label "missing"', "missing"),
    (
        ".data\ntarget: .word 1\n.text\nmain:\n    j target\n",
        "jump target",
        "target",
    ),
    (P + "botato $t0, $t1, $t2\n", 'unknown mnemonic "botato"', "botato"),
    (P + "add $t0, $t1\n", "expected 3 operands for add", "add"),
    (P + "syscall 5\n", "expected 0 operands for syscall", "syscall"),
]


@pytest.mark.parametrize(
    ("source", "needle", "segment"),
    PASS2_CASES,
    ids=[case[1] + ":" + case[2] for case in PASS2_CASES],
)
def test_pass2_errors_point_at_the_operand(source, needle, segment):
    assert _segment(source, _only_error(source, needle)) == segment


PSEUDO_CASES = [
    (P + "li $t0, 9999999999\n", "does not fit in 32 bits", "9999999999"),
    (P + "li $t0, abc\n", "is not a number", "abc"),
    (P + "la $t0, missing\n", 'undefined label "missing"', "missing"),
    (P + "bge $t0, $zero, missing\n", 'undefined label "missing"', "missing"),
    # No single source operand is identifiable: fall back to the mnemonic.
    (P + "li $bad, 5\n", "do not match", "li"),
    (P + "li $t0\n", "expected 2 operands", "li"),
]


@pytest.mark.parametrize(
    ("source", "needle", "segment"),
    PSEUDO_CASES,
    ids=[case[1] for case in PSEUDO_CASES],
)
def test_pseudo_errors_point_at_a_source_token(source, needle, segment):
    assert _segment(source, _only_error(source, needle)) == segment


def test_lint_and_assemble_share_one_error_shape():
    source = ".text\nmain:\nadd $t0, $t1, $invalid\n.word 1\n"
    api = MothApi()
    assembled = json.loads(api.assemble(source))["errors"]
    linted = lint_source(source)
    assert assembled == linted
    for error in linted:
        assert set(error) == {"line", "column", "length", "message"}
        assert error["length"] >= 1


def _run_to_stop(source: str) -> dict:
    api = MothApi()
    result = json.loads(api.assemble(source))
    assert result["errors"] == [], result["errors"]
    assert result["state"]["error"] is None
    assert result["state"]["runtimeError"] is None
    snap = result["state"]
    for _ in range(50):
        snap = json.loads(api.step())
        if snap["status"] in ("error", "finished", "halted", "input"):
            break
    return snap


RUNTIME_CASES = [
    (
        ".text\nmain:\n    li $t0, 2147483647\n    addi $t0, $t0, 1\n",
        "Arithmetic overflow",
        "addi",
    ),
    (
        ".data\nbuf: .space 4\n.text\nmain:\n"
        "    la $t0, buf\n    addi $t0, $t0, 1\n    lw $t1, 0($t0)\n",
        "Unaligned",
        "lw",
    ),
    (
        ".text\nmain:\n    div $t0, $t1, $zero\n",
        "Break instruction",
        "div",
    ),
    (
        ".text\nmain:\n    li $v0, 99\n    syscall\n",
        "Unsupported syscall",
        "syscall",
    ),
    (".text\nmain:\n    break\n", "Break instruction", "break"),
]


@pytest.mark.parametrize(
    ("source", "needle", "segment"),
    RUNTIME_CASES,
    ids=[case[1] for case in RUNTIME_CASES],
)
def test_runtime_error_points_at_the_mnemonic(source, needle, segment):
    snap = _run_to_stop(source)
    assert snap["status"] == "error", snap
    runtime = snap["runtimeError"]
    assert runtime is not None
    assert needle in snap["error"]
    assert runtime["message"] == snap["error"]
    assert runtime["address"] == snap["pc"]
    assert _segment(source, runtime) == segment


def test_runtime_error_without_an_instruction_has_null_line():
    snap = _run_to_stop(".text\nmain:\n    li $t0, 16\n    jr $t0\n")
    assert snap["status"] == "error"
    assert "No instruction" in snap["error"]
    assert snap["line"] is None
    runtime = snap["runtimeError"]
    assert runtime["line"] is None
    assert runtime["column"] is None
    assert runtime["length"] is None
    assert runtime["address"] == 16


def test_clean_snapshots_have_no_runtime_error():
    finished = _run_to_stop(".text\nmain:\n    li $v0, 10\n    syscall\n")
    assert finished["status"] == "finished"
    assert finished["error"] is None
    assert finished["runtimeError"] is None

    waiting = _run_to_stop(".text\nmain:\n    li $v0, 5\n    syscall\n")
    assert waiting["status"] == "input"
    assert waiting["error"] is None
    assert waiting["runtimeError"] is None


def test_threaded_run_snapshot_carries_the_runtime_error():
    api = MothApi()
    result = json.loads(
        api.assemble(".text\nmain:\n    li $t0, 2147483647\n    addi $t0, $t0, 1\n")
    )
    assert result["errors"] == []
    json.loads(api.run())
    snap = {}
    for _ in range(200):
        snap = json.loads(api.getState())
        if snap["status"] != "running":
            break
        time.sleep(0.02)
    assert snap["status"] == "error"
    assert snap["runtimeError"] is not None
    assert snap["runtimeError"]["line"] == 4
    assert snap["runtimeError"]["address"] == snap["pc"]
