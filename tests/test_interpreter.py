"""Simple, readable unit tests for the single-cycle MIPS interpreter."""

import pytest

from moth.asm import assemble
from moth.interpreter import ArithmeticOverflowError, ExecutionError, Interpreter
from moth.state import DATA_START, TEXT_START, State


def run_asm(source: str) -> State:
    """Assemble MIPS source code and run every instruction to completion."""
    program = assemble(source)
    assert not program.errors, f"Assembly errors: {program.errors}"

    state = State()
    interpreter = Interpreter(program, state)

    for _ in program.instructions:
        interpreter.step()

    return state


def test_single_step_and_zero_register():
    prog = assemble(
        """
        addi $t0, $zero, 15
        add  $zero, $t0, $t0
        """
    )
    state = State()
    interp = Interpreter(prog, state)

    # First step: PC advances by 4 and only $t0 (reg 8) changes
    res1 = interp.step()
    assert res1.mnemonic == "addi"
    assert res1.snapshot.pc == TEXT_START + 4
    assert res1.snapshot.regs[8] == 15
    assert res1.snapshot.changed_regs == (8,)

    # Second step: writes to $zero (reg 0) must be ignored
    res2 = interp.step()
    assert res2.snapshot.regs[0] == 0
    assert res2.snapshot.changed_regs == ()


def test_basic_arithmetic():
    state = run_asm(
        """
        addi  $t0, $zero, 20
        addi  $t1, $zero, 5
        add   $t2, $t0, $t1
        sub   $t3, $t0, $t1
        addiu $t4, $zero, -1
        addu  $t5, $t4, $t1
        subu  $t6, $t1, $t0
        """
    )

    assert state.read_reg(10) == 25  # $t2 = 20 + 5
    assert state.read_reg(11) == 15  # $t3 = 20 - 5
    assert state.read_reg(13) == 4  # $t5 = -1 + 5 (wraps)
    assert state.read_reg(14) == 0xFFFFFFF1  # $t6 = 5 - 20


def test_signed_overflow_raises_error():
    # INT32_MAX (0x7FFFFFFF) + 1 with addi must raise ArithmeticOverflowError
    with pytest.raises(ArithmeticOverflowError):
        run_asm(
            """
            lui  $t0, 0x7fff
            ori  $t0, $t0, 0xffff
            addi $t1, $t0, 1
            """
        )

    # INT32_MAX (0x7FFFFFFF) + 1 with add must raise ArithmeticOverflowError
    with pytest.raises(ArithmeticOverflowError):
        run_asm(
            """
            lui  $t0, 0x7fff
            ori  $t0, $t0, 0xffff
            addi $t1, $zero, 1
            add  $t2, $t0, $t1
            """
        )

    # INT32_MIN (0x80000000) - 1 with sub must raise ArithmeticOverflowError
    with pytest.raises(ArithmeticOverflowError):
        run_asm(
            """
            lui  $t0, 0x8000
            addi $t1, $zero, 1
            sub  $t2, $t0, $t1
            """
        )


def test_logic_and_set_less_than():
    state = run_asm(
        """
        ori   $t0, $zero, 12
        ori   $t1, $zero, 10
        and   $t2, $t0, $t1
        or    $t3, $t0, $t1
        xor   $t4, $t0, $t1
        nor   $t5, $zero, $zero
        andi  $t6, $t0, 4
        xori  $t7, $t0, 15
        addi  $s0, $zero, -5
        addi  $s1, $zero, 2
        slt   $a0, $s0, $s1
        sltu  $a1, $s0, $s1
        slti  $a2, $s0, 0
        sltiu $a3, $s0, 1
        sltiu $t8, $s0, -1
        """
    )

    assert state.read_reg(10) == 8  # $t2: 12 & 10
    assert state.read_reg(11) == 14  # $t3: 12 | 10
    assert state.read_reg(12) == 6  # $t4: 12 ^ 10
    assert state.read_reg(13) == 0xFFFFFFFF  # $t5: nor
    assert state.read_reg(14) == 4  # $t6: andi
    assert state.read_reg(15) == 3  # $t7: xori
    assert state.read_reg(4) == 1  # $a0: -5 < 2 (signed -> True)
    assert state.read_reg(5) == 0  # $a1: 0xFFFFFFFB < 2 (unsigned -> False)
    assert state.read_reg(6) == 1  # $a2: -5 < 0 (signed -> True)
    assert state.read_reg(7) == 0  # $a3: unsigned -> False
    assert state.read_reg(24) == 1  # $t8: 0xFFFFFFFB < 0xFFFFFFFF (signed-ext imm -> True)


def test_shifts_and_lui():
    state = run_asm(
        """
        addi $t0, $zero, 4
        sll  $t1, $t0, 2
        srl  $t2, $t1, 1
        lui  $t3, 0x8000
        srl  $t4, $t3, 4
        sra  $t5, $t3, 4
        """
    )

    assert state.read_reg(9) == 16  # $t1: 4 << 2
    assert state.read_reg(10) == 8  # $t2: 16 >> 1
    assert state.read_reg(12) == 0x08000000  # $t4: logical shift right
    assert state.read_reg(13) == 0xF8000000  # $t5: arithmetic shift right


def test_multiply_and_divide():
    state = run_asm(
        """
        addi $t0, $zero, -10
        addi $t1, $zero, 3
        div  $t0, $t1
        mflo $t2
        mfhi $t3
        mult $t0, $t1
        mflo $t4
        mfhi $t5
        """
    )

    assert state.read_reg(10) == 0xFFFFFFFD  # $t2: -10 / 3 = -3
    assert state.read_reg(11) == 0xFFFFFFFF  # $t3: -10 % 3 = -1
    assert state.read_reg(12) == 0xFFFFFFE2  # $t4: -10 * 3 = -30
    assert state.read_reg(13) == 0xFFFFFFFF  # $t5: sign extension in HI

    # QtSPIM traps on division by zero. MARS leaves HI/LO unchanged.
    with pytest.raises(ExecutionError):
        run_asm(
            """
            addi $t0, $zero, 10
            div  $t0, $zero
            """
        )


def test_division_truncates_toward_zero():
    state = run_asm(
        """
        addi $t0, $zero, 7
        addi $t1, $zero, -2
        div  $t0, $t1
        mflo $t2
        mfhi $t3
        lui  $t4, 0x8000
        addi $t5, $zero, -1
        div  $t4, $t5
        mflo $t6
        """
    )

    assert state.read_reg(10) == 0xFFFFFFFD  # 7 / -2 = -3
    assert state.read_reg(11) == 1  # 7 % -2 = 1
    assert state.read_reg(14) == 0x80000000  # INT_MIN / -1 wraps


def test_memory_loads_and_stores():
    state = run_asm(
        """
        lui  $s0, 0x1001
        addi $t0, $zero, -5
        sw   $t0, 0($s0)
        lw   $t1, 0($s0)
        lb   $t2, 0($s0)
        lbu  $t3, 0($s0)
        lh   $t4, 0($s0)
        lhu  $t5, 0($s0)
        addi $t6, $zero, 0x1234
        sb   $t6, 4($s0)
        sh   $t6, 6($s0)
        lbu  $t7, 4($s0)
        lhu  $t8, 6($s0)
        """
    )

    assert state.read_reg(9) == 0xFFFFFFFB  # lw
    assert state.read_reg(10) == 0xFFFFFFFB  # lb (signed)
    assert state.read_reg(11) == 0xFB  # lbu (unsigned)
    assert state.read_reg(12) == 0xFFFFFFFB  # lh (signed)
    assert state.read_reg(13) == 0xFFFB  # lhu (unsigned)
    assert state.read_reg(15) == 0x34  # sb -> lbu
    assert state.read_reg(24) == 0x1234  # sh -> lhu

    # Unaligned word access must raise ExecutionError
    with pytest.raises(ExecutionError):
        run_asm(
            """
            lui $s0, 0x1001
            lw  $t0, 2($s0)
            """
        )

    # Unaligned halfword access must raise ExecutionError
    with pytest.raises(ExecutionError):
        run_asm(
            """
            lui $s0, 0x1001
            lh  $t0, 1($s0)
            """
        )


def test_data_section_is_loaded_into_memory():
    state = run_asm(
        """
        .data
        num:  .word 0x12345678
        byte: .byte -5
        .text
        la  $s0, num
        lw  $t0, 0($s0)
        la  $s1, byte
        lb  $t1, 0($s1)
        """
    )

    assert state.read_reg(8) == 0x12345678  # $t0
    assert state.read_reg(9) == 0xFFFFFFFB  # $t1


def test_snapshot_contains_memory():
    prog = assemble(
        """
        .data
        n: .word 0x12345678
        .text
        addi $t0, $zero, 1
        """
    )
    snap = Interpreter(prog, State()).step().snapshot

    assert snap.memory[DATA_START] == 0x78
    assert snap.output == ""
    assert snap.halted is False


def test_snapshot_memory_is_shared_between_steps_without_writes():
    prog = assemble(
        """
        addi $t0, $zero, 7
        addi $t1, $zero, 8
        """
    )
    interp = Interpreter(prog, State())

    first = interp.step().snapshot
    second = interp.step().snapshot

    assert first.memory is second.memory


def test_snapshot_memory_is_copied_after_a_write():
    prog = assemble(
        """
        .data
        n: .word 0
        .text
        addi $t0, $zero, 7
        la   $t2, n
        sw   $t0, 0($t2)
        addi $t1, $zero, 9
        """
    )
    interp = Interpreter(prog, State())
    steps = [interp.step() for _ in prog.instructions]

    store = next(i for i, step in enumerate(steps) if step.mnemonic == "sw")
    address = prog.symbols["n"]
    before = steps[store - 1].snapshot
    during = steps[store].snapshot
    after = steps[store + 1].snapshot

    assert during.memory is not before.memory
    assert after.memory is during.memory
    assert before.memory[address] == 0
    assert during.memory[address] == 7


def test_unsupported_instruction_raises_error():
    # Syscalls live in syscalls.py and must fail here
    with pytest.raises(ExecutionError) as exc_info:
        run_asm("syscall")
    assert f"0x{TEXT_START:08X}" in str(exc_info.value)
    assert "0x0000000C" in str(exc_info.value)


def test_step_past_end_raises_error():
    prog = assemble("addi $t0, $zero, 1")
    state = State()
    interp = Interpreter(prog, state)
    interp.step()

    with pytest.raises(ExecutionError) as exc_info:
        interp.step()
    assert f"0x{TEXT_START + 4:08X}" in str(exc_info.value)
