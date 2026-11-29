# TO RUN: python -m pytest tests/test_control_flow.py -v
# Expected: 11 passed

import pytest

from moth.interpreter_control import branch_taken, branch_target, jump_target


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
