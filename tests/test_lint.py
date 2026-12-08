"""Live linting must report exactly what the assembler reports.

The editor calls ``MothApi.lint`` while the user types. These tests compare
that endpoint with the engine over every fixture in ``tests/fixtures`` and
check that linting never touches a loaded debug session.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from moth.asm import assemble
from moth.desktop import MothApi
from moth.language import lint_source

FIXTURES = Path(__file__).parent / "fixtures"
ASM_FILES = sorted(FIXTURES.rglob("*.asm"))


def engine_errors(source: str) -> list[tuple[int, int, str]]:
    return [(error.line, error.column, error.message) for error in assemble(source).errors]


def test_fixture_set_is_not_empty():
    assert len(ASM_FILES) == 33


@pytest.mark.parametrize("path", ASM_FILES, ids=lambda path: path.name)
def test_lint_matches_the_engine(path: Path):
    source = path.read_text(encoding="utf-8")
    expected = engine_errors(source)
    actual = [(error["line"], error["column"], error["message"]) for error in lint_source(source)]
    assert actual == expected


@pytest.mark.parametrize("path", ASM_FILES, ids=lambda path: path.name)
def test_api_lint_matches_the_engine(path: Path):
    source = path.read_text(encoding="utf-8")
    api = MothApi()
    payload = json.loads(api.lint(source))
    assert payload["errors"] == lint_source(source)


def test_lint_does_not_disturb_a_debug_session():
    program = "\n".join(
        [
            ".text",
            "main:",
            "addiu $t0, $zero, 5",
            "addiu $t1, $zero, 7",
        ]
    )
    api = MothApi()
    assert json.loads(api.assemble(program))["errors"] == []
    before = json.loads(api.step())

    linted = json.loads(api.lint(".text\nmain:\naddiu $t0, $t1\n"))
    assert len(linted["errors"]) == 1

    after = json.loads(api.getState())
    for key in ("pc", "line", "registers", "memory", "breakpoints", "halted", "output"):
        assert after[key] == before[key]
    assert after["status"] == "ready"


def test_lint_reports_every_error_in_the_file():
    source = "\n".join(
        [
            ".text",
            "main:",
            "addiu $t0, $t1",
            "lw $t2, $t3",
            "beq $t0",
        ]
    )
    errors = lint_source(source)
    assert [error["line"] for error in errors] == [3, 4, 5]


def test_trailing_comma_reports_a_missing_operand():
    # `li $v0,` splits into two operands, one of them empty. The old message
    # said "expected 2 operands, got 2", which reads like a contradiction.
    for line in ("li $v0,", "li ,"):
        errors = lint_source(f".text\nmain:\n{line}\n")
        assert [(error["line"], error["message"]) for error in errors] == [
            (3, "expected operand, found an empty value")
        ]
