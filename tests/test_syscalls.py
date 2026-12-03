"""Unit tests for MIPS syscall services."""

import pytest

from moth.asm import assemble
from moth.interpreter import ExecutionError, Interpreter
from moth.state import State


def test_print_negative_integer():
    program = assemble(
        """
        addi $v0, $zero, 1
        addi $a0, $zero, -42
        syscall
        """
    )

    interpreter = Interpreter(program, State())

    interpreter.step()
    interpreter.step()
    result = interpreter.step()

    assert result.mnemonic == "syscall"
    assert result.snapshot.output == "-42\n"


def test_print_string():
    program = assemble(
        """
        .data
        message: .asciiz "Hello, MIPS!"
        .text
        addi $v0, $zero, 4
        la   $a0, message
        syscall
        """
    )

    interpreter = Interpreter(program, State())

    for _ in program.instructions:
        result = interpreter.step()

    assert result.mnemonic == "syscall"
    assert result.snapshot.output == "Hello, MIPS!\n"


def test_read_integer_twice():
    program = assemble(
        """
        addi $v0, $zero, 5
        syscall

        addi $v0, $zero, 5
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=[17, -9])

    interpreter.step()  # Set syscall service to 5
    first_result = interpreter.step()  # Read 17

    interpreter.step()  # Set syscall service to 5 again
    second_result = interpreter.step()  # Read -9

    assert first_result.snapshot.regs[2] == 17
    assert second_result.snapshot.regs[2] == 0xFFFFFFF7

    assert interpreter.inputs == []


def test_print_char():
    program = assemble(
        """
        addi $v0, $zero, 11
        addi $a0, $zero, 65
        syscall
        """
    )

    interpreter = Interpreter(program, State())

    for _ in program.instructions:
        interpreter.step()

    assert interpreter.output == "A"


def test_read_integer_from_string():
    program = assemble(
        """
        addi $v0, $zero, 5
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=["-9"])
    interpreter.step()
    result = interpreter.step()

    assert result.snapshot.regs[2] == 0xFFFFFFF7


def test_read_string():
    program = assemble(
        """
        .data
        buffer: .space 8
        .text
        addi $v0, $zero, 8
        la   $a0, buffer
        addi $a1, $zero, 8
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=["hello\n"])
    for _ in program.instructions:
        interpreter.step()

    address = program.symbols["buffer"]
    assert [interpreter.state.memory.read_byte(address + i) for i in range(6)] == list(b"hello\n")
    assert interpreter.state.memory.read_byte(address + 6) == 0


def test_read_string_truncates_and_stops_at_newline():
    program = assemble(
        """
        .data
        buffer: .space 8
        .text
        addi $v0, $zero, 8
        la   $a0, buffer
        addi $a1, $zero, 4
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=["hello\nthere"])
    for _ in program.instructions:
        interpreter.step()

    address = program.symbols["buffer"]
    assert [interpreter.state.memory.read_byte(address + i) for i in range(4)] == list(b"hel\x00")
    assert interpreter.inputs == ["there"]


def test_read_string_leaves_the_rest_of_the_input():
    program = assemble(
        """
        .data
        buffer: .space 8
        .text
        addi $v0, $zero, 8
        la   $a0, buffer
        addi $a1, $zero, 8
        syscall
        addi $v0, $zero, 12
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=["hello\nZ"])
    for _ in program.instructions:
        interpreter.step()

    assert interpreter.state.read_reg(2) == ord("Z")


def test_read_char_from_string():
    program = assemble(
        """
        addi $v0, $zero, 12
        syscall
        addi $v0, $zero, 12
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=["ab"])
    interpreter.step()
    first = interpreter.step()
    interpreter.step()
    second = interpreter.step()

    assert first.snapshot.regs[2] == ord("a")
    assert second.snapshot.regs[2] == ord("b")
    assert interpreter.inputs == []


def test_read_char_from_integer():
    program = assemble(
        """
        addi $v0, $zero, 12
        syscall
        """
    )

    interpreter = Interpreter(program, State(), inputs=[66])
    interpreter.step()
    result = interpreter.step()

    assert result.snapshot.regs[2] == 66


def test_read_without_input_raises():
    program = assemble(
        """
        addi $v0, $zero, 12
        syscall
        """
    )

    interpreter = Interpreter(program, State())
    interpreter.step()

    with pytest.raises(ExecutionError):
        interpreter.step()


def test_exit2():
    program = assemble(
        """
        addi $v0, $zero, 17
        addi $a0, $zero, 3
        syscall
        addi $t0, $zero, 100
        """
    )

    interpreter = Interpreter(program, State())
    interpreter.step()
    interpreter.step()
    result = interpreter.step()

    assert result.snapshot.halted is True
    assert interpreter.state.read_reg(8) == 0


def test_exit():
    program = assemble(
        """
        addi $v0, $zero, 10
        syscall
        addi $t0, $zero, 100
        """
    )

    interpreter = Interpreter(program, State())

    interpreter.step()
    result = interpreter.step()

    assert result.snapshot.halted is True
    assert result.snapshot.pc == result.address
    assert interpreter.state.read_reg(8) == 0

    assert interpreter.state.pc == result.address
