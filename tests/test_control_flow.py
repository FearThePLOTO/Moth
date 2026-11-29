# TO RUN: python -m pytest tests/test_control_flow.py -v
# Expected: 20 passed

import pytest

from moth.interpreter_control import (
    CallFrame,
    branch_taken,
    branch_target,
    call_frame,
    find_label,
    jump_target,
)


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
    assert jump_target(0x100015) == 0x00400054


def test_jump_target_max():
    assert jump_target(0x3FFFFFF) == 0x0FFFFFFC


@pytest.mark.parametrize(
    ("mnemonic", "rs", "rt", "taken"),
    [
        ("beq", 5, 5, True),
        ("beq", 5, 6, False),
        ("bne", 5, 6, True),
        ("bne", 5, 5, False),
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
