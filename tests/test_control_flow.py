# TO RUN: python -m pytest tests/test_control_flow.py -v
# Expected: 36 passed

import pytest

from moth.asm import assemble
from moth.interpreter import Interpreter
from moth.interpreter_control import (
    CallFrame,
    branch_taken,
    branch_target,
    call_frame,
    execute_control,
    find_label,
    jump_target,
)
from moth.state import INITIAL_SP, TEXT_START, State


def make_interpreter(source: str) -> Interpreter:
    program = assemble(source)
    assert not program.errors, f"Assembly errors: {program.errors}"
    return Interpreter(program, State())


def run_steps(interp: Interpreter, count: int) -> list:
    return [interp.step() for _ in range(count)]


# ---- helper functions ----


def test_branch_target_forward():
    # beq at 0x00400044 with imm 3 lands on 0x00400054
    assert branch_target(0x00400044, 3) == 0x00400054


def test_branch_target_zero_offset():
    # imm 0 is the very next instruction
    assert branch_target(0x00400000, 0) == 0x00400004


def test_branch_target_backward():
    assert branch_target(0x00400010, -3) == 0x00400008


def test_branch_target_to_itself():
    # imm -1 points back at the branch, an endless loop
    assert branch_target(0x00400010, -1) == 0x00400010


def test_jump_target():
    assert jump_target(0x00400000, 0x100015) == 0x00400054


def test_jump_target_max():
    assert jump_target(0x00400000, 0x3FFFFFF) == 0x0FFFFFFC


def test_jump_target_keeps_top_bits_of_pc_plus_4():
    assert jump_target(0x0FFFFFFC, 0) == 0x10000000


@pytest.mark.parametrize(
    ("mnemonic", "rs", "rt", "taken"),
    [
        ("beq", 5, 5, True),
        ("beq", 5, 6, False),
        ("bne", 5, 6, True),
        ("bne", 5, 5, False),
        ("bltz", 0x80000000, 0, True),
        ("bltz", 5, 0, False),
    ],
)
def test_branch_taken(mnemonic, rs, rt, taken):
    assert branch_taken(mnemonic, rs, rt) is taken


def test_branch_taken_rejects_other_mnemonics():
    with pytest.raises(ValueError):
        branch_taken("add", 1, 1)


SYMBOLS = {"main": 0x00400000, "foo": 0x00400020}


def test_find_label_exact():
    assert find_label(SYMBOLS, 0x00400020) == "foo"


def test_find_label_between_two_labels():
    assert find_label(SYMBOLS, 0x00400028) == "foo"


def test_find_label_ignores_labels_after_the_address():
    assert find_label(SYMBOLS, 0x00400010) == "main"


def test_find_label_after_the_last_label():
    assert find_label(SYMBOLS, 0x00400100) == "foo"


def test_find_label_before_the_first_label():
    assert find_label(SYMBOLS, 0x003FFFFC) is None


def test_find_label_no_symbols():
    assert find_label({}, 0x00400000) is None


def test_find_label_same_address_keeps_the_first():
    assert find_label({"a": 0x00400000, "b": 0x00400000}, 0x00400000) == "a"


def test_call_frame():
    frame = call_frame(0x00400040, 0x00400028, 0x7FFFFFFC, SYMBOLS)

    assert frame == CallFrame(0x00400044, "foo", 0x7FFFFFFC)
    assert frame.return_address == 0x00400044
    assert frame.label == "foo"
    assert frame.saved_sp == 0x7FFFFFFC


def test_call_frame_is_a_plain_tuple_too():
    frame = call_frame(0x00400040, 0x00400028, 0x7FFFFFFC, SYMBOLS)

    return_address, label, saved_sp = frame

    assert (return_address, label, saved_sp) == (0x00400044, "foo", 0x7FFFFFFC)
    assert frame == (0x00400044, "foo", 0x7FFFFFFC)


def test_execute_control_rejects_other_mnemonics():
    program = assemble("add $t0, $t1, $t2")

    with pytest.raises(ValueError):
        execute_control("add", {}, State(), program, [])


# ---- branches ----

BRANCH_SOURCE = """
    addi $t0, $zero, 5
    addi $t1, $zero, {second}
    {branch} $t0, $t1, skip
    addi $t2, $zero, 1
skip:
    addi $t3, $zero, 2
"""


def test_beq_taken_skips_one_instruction():
    interp = make_interpreter(BRANCH_SOURCE.format(second=5, branch="beq"))

    results = run_steps(interp, 4)

    assert results[2].mnemonic == "beq"
    assert results[2].snapshot.pc == TEXT_START + 16
    assert interp.state.read_reg(10) == 0
    assert interp.state.read_reg(11) == 2


def test_beq_not_taken_falls_through():
    interp = make_interpreter(BRANCH_SOURCE.format(second=6, branch="beq"))

    results = run_steps(interp, 4)

    assert results[2].snapshot.pc == TEXT_START + 12
    assert interp.state.read_reg(10) == 1


def test_bne_taken_skips_one_instruction():
    interp = make_interpreter(BRANCH_SOURCE.format(second=6, branch="bne"))

    results = run_steps(interp, 4)

    assert results[2].snapshot.pc == TEXT_START + 16
    assert interp.state.read_reg(10) == 0


def test_bne_not_taken_falls_through():
    interp = make_interpreter(BRANCH_SOURCE.format(second=5, branch="bne"))

    results = run_steps(interp, 4)

    assert results[2].snapshot.pc == TEXT_START + 12
    assert interp.state.read_reg(10) == 1


def test_branch_changes_no_registers():
    interp = make_interpreter(BRANCH_SOURCE.format(second=5, branch="beq"))

    results = run_steps(interp, 3)

    assert results[2].snapshot.changed_regs == ()


def test_bltz_branches_on_a_negative_register():
    interp = make_interpreter(
        """
        addi $t0, $zero, -1
        bltz $t0, skip
        addi $t1, $zero, 1
    skip:
        addi $t2, $zero, 2
        """
    )

    results = run_steps(interp, 3)

    assert results[1].mnemonic == "bltz"
    assert results[1].snapshot.pc == TEXT_START + 12
    assert interp.state.read_reg(9) == 0
    assert interp.state.read_reg(10) == 2


def test_backward_branch_loops_until_the_counter_is_zero():
    interp = make_interpreter(
        """
        addi $t0, $zero, 3
    loop:
        addi $t0, $t0, -1
        bne  $t0, $zero, loop
        addi $t1, $zero, 9
        """
    )

    # addi, then three rounds of (addi, bne), then the last addi
    results = run_steps(interp, 8)

    loop_address = interp.program.symbols["loop"]
    assert results[2].snapshot.pc == loop_address  # first bne jumps back
    assert results[6].snapshot.pc == loop_address + 8  # last bne falls through
    assert interp.state.read_reg(8) == 0
    assert interp.state.read_reg(9) == 9


# ---- jumps ----


def test_j_skips_instructions():
    interp = make_interpreter(
        """
        j end
        addi $t0, $zero, 1
    end:
        addi $t1, $zero, 2
        """
    )

    results = run_steps(interp, 2)

    assert results[0].snapshot.pc == TEXT_START + 8
    assert interp.state.read_reg(8) == 0
    assert interp.state.read_reg(9) == 2
    assert interp.call_stack == []


# ---- calls and returns ----

NESTED_CALLS = """
main:
    jal outer
    addi $s0, $zero, 1
    j end
outer:
    addi $sp, $sp, -4
    sw   $ra, 0($sp)
    jal  inner
    lw   $ra, 0($sp)
    addi $sp, $sp, 4
    jr   $ra
inner:
    addi $t0, $zero, 7
    jr   $ra
end:
    addi $s1, $zero, 2
"""


def test_jal_saves_return_address_and_pushes_a_frame():
    interp = make_interpreter(NESTED_CALLS)

    result = interp.step()

    assert result.mnemonic == "jal"
    assert interp.state.read_reg(31) == TEXT_START + 4
    assert result.snapshot.changed_regs == (31,)
    assert result.snapshot.pc == interp.program.symbols["outer"]
    assert interp.call_stack == [CallFrame(TEXT_START + 4, "outer", INITIAL_SP)]


def test_call_stack_follows_the_nesting():
    interp = make_interpreter(NESTED_CALLS)
    depth = []

    for _ in range(12):
        interp.step()
        depth.append(len(interp.call_stack))

    # jal outer, addi, sw, jal inner, addi, jr, lw, addi, jr, addi, j, addi
    assert depth == [1, 1, 1, 2, 2, 1, 1, 1, 0, 0, 0, 0]


def test_nested_frames_have_the_right_labels_and_saved_sp():
    interp = make_interpreter(NESTED_CALLS)

    run_steps(interp, 4)  # up to and including jal inner

    outer_frame, inner_frame = interp.call_stack
    assert outer_frame.label == "outer"
    assert outer_frame.saved_sp == INITIAL_SP
    assert inner_frame.label == "inner"
    assert inner_frame.saved_sp == INITIAL_SP - 4
    assert inner_frame.return_address == interp.program.symbols["outer"] + 12


def test_nested_calls_return_to_the_right_places():
    interp = make_interpreter(NESTED_CALLS)

    run_steps(interp, 12)

    assert interp.state.read_reg(8) == 7  # inner ran
    assert interp.state.read_reg(16) == 1  # main continued after jal outer
    assert interp.state.read_reg(17) == 2  # j end worked
    assert interp.state.read_reg(29) == INITIAL_SP  # $sp restored
    assert interp.call_stack == []


def test_jr_ra_with_empty_stack_just_jumps():
    interp = make_interpreter(
        """
        jr   $ra
        addi $t0, $zero, 1
        addi $t1, $zero, 2
        """
    )
    interp.state.write_reg(31, TEXT_START + 8)

    result = interp.step()

    assert result.snapshot.pc == TEXT_START + 8
    assert interp.call_stack == []


def test_jr_other_register_returns_to_caller_pops():
    interp = make_interpreter(
        """
        jal  f
        addi $s0, $zero, 1
    f:
        addi $t0, $ra, 0
        jr   $t0
        """
    )

    run_steps(interp, 3)  # jal f, addi $t0, jr $t0

    assert interp.state.pc == TEXT_START + 4
    assert interp.call_stack == []


def test_jr_to_another_address_does_not_pop():
    interp = make_interpreter(
        """
        jal  f
    back:
        addi $s0, $zero, 1
    f:
        jr   $t0
        """
    )
    interp.state.write_reg(8, TEXT_START)

    interp.step()  # jal f
    assert len(interp.call_stack) == 1
    interp.step()  # jr $t0

    assert interp.state.pc == TEXT_START
    assert len(interp.call_stack) == 1
