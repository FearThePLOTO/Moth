"""Command line interface tests."""

import io

from moth.cli import main

PROGRAM = """\
.data
msg: .asciiz "hi"
.text
main:
    li $t0, 5
    la $a0, msg
    li $v0, 4
    syscall
    li $v0, 10
    syscall
"""


def write(tmp_path, source, name="program.asm"):
    path = tmp_path / name
    path.write_text(source, encoding="utf-8")
    return str(path)


def test_asm_prints_address_word_and_source(tmp_path, capsys):
    path = write(tmp_path, PROGRAM)

    assert main(["asm", path]) == 0

    out = capsys.readouterr().out.splitlines()
    assert out[0].startswith("00400000  24080005  addiu $t0, $0, 5")
    assert len(out) == 7


def test_asm_reports_errors_with_path_and_line(tmp_path, capsys):
    path = write(tmp_path, ".text\nmain:\n    add $t0, 1\n")

    assert main(["asm", path]) == 1

    err = capsys.readouterr().err
    assert err.startswith(f"{path}:3: ")
    assert "add" in err


def test_run_prints_program_output(tmp_path, capsys):
    path = write(tmp_path, PROGRAM)

    assert main(["run", path]) == 0

    assert capsys.readouterr().out == "hi"


def test_run_preloads_inputs_in_order(tmp_path, capsys):
    path = write(
        tmp_path,
        """\
.text
main:
    li $v0, 5
    syscall
    add $a0, $v0, $zero
    li $v0, 1
    syscall
    li $v0, 10
    syscall
""",
    )

    assert main(["run", path, "--input", "42"]) == 0

    assert capsys.readouterr().out == "42"


def test_run_treats_top_level_return_as_the_end(tmp_path, capsys):
    path = write(tmp_path, ".text\nmain:\n    jr $ra\n")

    assert main(["run", path]) == 0

    captured = capsys.readouterr()
    assert captured.out == ""
    assert captured.err == ""


def test_run_reports_execution_errors(tmp_path, capsys):
    path = write(tmp_path, ".text\nmain:\n    break\n")

    assert main(["run", path]) == 1

    captured = capsys.readouterr()
    assert captured.out == ""
    assert "Break instruction" in captured.err
    assert "0x00400000" in captured.err


def test_run_reports_a_missing_file(tmp_path, capsys):
    missing = str(tmp_path / "nope.asm")

    assert main(["run", missing]) == 1

    assert missing in capsys.readouterr().err


def test_debug_steps_and_prints_registers(tmp_path, capsys, monkeypatch):
    path = write(tmp_path, PROGRAM)
    monkeypatch.setattr("sys.stdin", io.StringIO("p $t0\ns 2\np $t0\nq\n"))

    assert main(["debug", path]) == 0

    out = capsys.readouterr().out
    assert "$t0 = 0x00000000 (0)" in out
    assert "$t0 = 0x00000005 (5)" in out
    assert "[step] 0x00400008" in out


def test_debug_stops_at_a_source_breakpoint(tmp_path, capsys, monkeypatch):
    path = write(tmp_path, PROGRAM)
    monkeypatch.setattr("sys.stdin", io.StringIO("b 7\nr\nq\n"))

    assert main(["debug", path]) == 0

    out = capsys.readouterr().out
    assert "breakpoint at 0x0040000C" in out
    assert "[breakpoint] 0x0040000C  addiu $v0, $0, 4" in out


def test_debug_reports_an_unaligned_memory_address(tmp_path, capsys, monkeypatch):
    path = write(tmp_path, PROGRAM)
    monkeypatch.setattr("sys.stdin", io.StringIO("m 0x10010002\nq\n"))

    assert main(["debug", path]) == 0

    assert "not word aligned" in capsys.readouterr().err


def test_debug_prints_memory_words(tmp_path, capsys, monkeypatch):
    path = write(tmp_path, PROGRAM)
    monkeypatch.setattr("sys.stdin", io.StringIO("m 0x10010000 2\nq\n"))

    assert main(["debug", path]) == 0

    out = capsys.readouterr().out
    assert "0x10010000: 0x00006968" in out
    assert "0x10010004: 0x00000000" in out
