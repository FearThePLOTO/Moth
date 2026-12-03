from pathlib import Path

import pytest

from moth.asm import assemble
from moth.asm.pass2 import encode
from moth.asm.pseudo import expand, word_count
from moth.model import Program


def test_small_program_words():
    program = assemble(
        "        .text\n"
        "        li   $t0, 5\n"
        "        sw   $t0, 0($s0)\n"
        "        bne  $t0, $zero, done\n"
        "        j    done\n"
        "done:\n"
        "        syscall\n"
    )

    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x24080005,
        0xAE080000,
        0x15000001,
        0x08100004,
        0x0000000C,
    ]
    assert program.instructions[0].text == "addiu $t0, $0, 5"


def test_forward_label_and_branch_offset():
    program = assemble(".text\nloop: addi $t1, $t1, -1\n      bne  $t1, $zero, loop\n")

    assert program.errors == []
    assert program.symbols["loop"] == 0x00400000
    assert program.instructions[1].word == 0x1520FFFE


def test_branch_out_of_range_reports_byte_distance():
    program = Program([], {"far": 0x00400000 + 32768 * 4 + 8}, [], {})
    with pytest.raises(ValueError, match="131068"):
        encode("bne", "$t0, $zero, far", 0x00400000, program, 1)


def test_jump_out_of_region_reports_error():
    program = Program([], {"far": 0x10000000}, [], {})
    with pytest.raises(ValueError, match="out of reach"):
        encode("j", "far", 0x00400000, program, 1)


def test_mnemonics_and_registers_are_case_insensitive():
    program = assemble(".text\nADD $t0, $T1, $t2\nLI $t0, 5\nNOP\n")
    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x012A4020,
        0x24080005,
        0x00000000,
    ]


def test_shift_amount_out_of_range_is_an_error():
    program = assemble(".text\nsll $t0, $t1, 32\n")
    assert len(program.errors) == 1
    assert "shift amount 32" in program.errors[0].message


def test_mfhi_and_mflo_use_rd():
    program = assemble(".text\nmfhi $t0\nmflo $t1\n")
    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x00004010,
        0x00004812,
    ]


def test_bltz_sllv_and_mul_match_mars():
    program = assemble(
        "        .text\n"
        "        bltz $t0, skip\n"
        "        sllv $t2, $t2, $t1\n"
        "        mul  $t0, $t1, $t2\n"
        "skip:\n"
        "        nop\n"
    )

    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x05000002,
        0x012A5004,
        0x712A4002,
        0x00000000,
    ]


def test_break_and_three_operand_div_match_mars():
    program = assemble("        .text\n        break\n        div  $t3, $t0, $t1\n")

    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x0000000D,
        0x15200001,
        0x0000000D,
        0x0109001A,
        0x00005812,
    ]


def test_signed_hex_immediates_match_mars():
    program = assemble(".text\naddi $t0, $t1, 0xFFFFFFFF\nlw $t0, 0xFFFFFFFF($s0)\n")
    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x2128FFFF,
        0x8E08FFFF,
    ]


def test_leading_zero_and_character_immediates():
    program = assemble(".text\nli $t0, 08\nli $t1, 'a'\n")
    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x24080008,
        0x24090061,
    ]


def test_character_literals_with_commas_and_parentheses():
    program = assemble(
        ".text\nli $t0, ','\nli $t1, '('\nli $t2, ')'\nslti $t3, $t4, ','\nlui $t5, ','\n"
    )
    assert program.errors == []
    assert [instruction.word for instruction in program.instructions] == [
        0x2408002C,
        0x24090028,
        0x240A0029,
        0x298B002C,
        0x3C0D002C,
    ]


def test_lui_negative_is_an_error():
    program = assemble(".text\nlui $t0, -1\n")
    assert len(program.errors) == 1
    assert "does not fit in 16 bits" in program.errors[0].message


def test_every_supported_mars_rule_has_matching_word_count():
    rules = Path(__file__).parents[1] / "src" / "moth" / "asm" / "PseudoOps.txt"
    checked = 0

    for line in rules.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        source = line.split("\t")[0].strip()
        if not source:
            continue
        mnemonic, _, operands = source.partition(" ")
        try:
            expanded = expand(mnemonic, operands)
        except ValueError:
            continue
        checked += 1
        actual = 1 if expanded is None else len(expanded)
        assert word_count(mnemonic, operands) == actual, source

    assert checked > 100


def test_pseudo_expansion_word_count_agrees():
    program = assemble(
        ".text\n"
        "      li   $t0, 0xFFFFFFFF\n"
        "      la   $t0, msg\n"
        "      bge  $t0, 100000, done\n"
        "      abs  $t1, $t0\n"
        "done: nop\n"
        ".data\n"
        'msg: .asciiz "hi"\n'
    )

    assert program.errors == []
    assert all(instruction.word is not None for instruction in program.instructions)
    assert program.instructions[0].address == 0x00400000
    assert program.instructions[1].address == 0x00400004
