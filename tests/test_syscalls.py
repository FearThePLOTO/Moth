"""Unit tests for MIPS syscall services."""

from moth.asm import assemble
from moth.interpreter import Interpreter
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
