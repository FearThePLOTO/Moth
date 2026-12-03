"""Lab programs checked against MARS reference data."""

import json
from pathlib import Path

import pytest

from moth.asm import assemble
from moth.debugger import Debugger
from moth.interpreter import Interpreter
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import DATA_START, INITIAL_SP, State

LABS = Path(__file__).parent / "fixtures" / "labs"
REFERENCE = json.loads((LABS / "reference.json").read_text(encoding="utf-8"))
PROGRAMS = REFERENCE["programs"]

# MARS starts at main, like QtSPIM. Moth starts at the first instruction.
RUN_PROGRAMS = [name for name, entry in PROGRAMS.items() if "run" in entry]

# These differ because MARS and Moth use different startup values.
STARTUP_REGISTERS = {"$zero", "$at", "$gp", "$sp", "$k0", "$k1"}


def assemble_lab(name):
    program = assemble((LABS / f"{name}.asm").read_text(encoding="utf-8"))
    assert not program.errors, program.errors
    return program


def build(name):
    program = assemble_lab(name)
    state = State()
    state.pc = program.symbols.get("main", state.pc)
    return Debugger(Interpreter(program, state))


def run_lab(name):
    program = assemble_lab(name)
    state = State()
    state.pc = program.symbols.get("main", state.pc)
    interpreter = Interpreter(program, state, inputs=PROGRAMS[name]["run"]["inputs"])
    event = Debugger(interpreter).run()
    return interpreter, event


def instruction_format(word):
    opcode = word >> 26
    if opcode in (0, 0x1C):
        return "R"
    if opcode in (2, 3):
        return "J"
    return "I"


@pytest.mark.parametrize("name", sorted(PROGRAMS))
def test_assembled_words_match_mars(name):
    words = [instruction.word for instruction in assemble_lab(name).instructions]
    expected = [int(word, 16) for word in PROGRAMS[name]["words"]]
    assert words == expected


@pytest.mark.parametrize("fmt", ["R", "I", "J"])
def test_word_pass_rate_per_format(fmt):
    passed = 0
    total = 0
    for name, entry in PROGRAMS.items():
        words = [instruction.word for instruction in assemble_lab(name).instructions]
        expected = (int(word, 16) for word in entry["words"])
        for got, want in zip(words, expected, strict=True):
            if instruction_format(want) != fmt:
                continue
            total += 1
            passed += got == want
    assert total > 0
    assert passed == total, f"{fmt}: {passed}/{total} words match MARS"


@pytest.mark.parametrize("name", RUN_PROGRAMS)
def test_final_state_matches_mars(name):
    entry = PROGRAMS[name]["run"]
    interpreter, event = run_lab(name)

    assert interpreter.output == entry["output"]
    # The newline after print integer and print string is the Moth spec, not MARS.
    assert entry["output"].replace("\n", "") == entry["mars_output"].replace("\n", "")

    assert event.reason in ("finished", "error")
    if event.reason == "error":
        # The lab program returns through $ra at top level, where Moth has no startup code.
        assert event.address == 0
        assert "No instruction" in event.error.reason

    for name_, want in entry["registers"].items():
        if name_ in STARTUP_REGISTERS:
            continue
        got = interpreter.state.read_reg(REGISTER_NAME_TO_NUMBER[name_])
        assert got == int(want, 16), f"{name_}: {got:#010x} != {want}"

    sp = interpreter.state.read_reg(REGISTER_NAME_TO_NUMBER["$sp"])
    assert sp - INITIAL_SP == entry["sp_offset"]

    memory = interpreter.state.memory
    for offset, want in entry["data"].items():
        if int(want, 16) == 0:
            continue
        address = DATA_START + int(offset) * 4
        assert memory.read_word(address) == int(want, 16), f"data word {offset}"

    expected_offsets = {int(offset) for offset in entry["data"]}
    for address, value in memory.data.items():
        if value and DATA_START <= address < DATA_START + 0x1000:
            assert (address - DATA_START) // 4 in expected_offsets

    for offset, want in entry["stack"].items():
        address = INITIAL_SP + int(offset)
        assert memory.read_word(address) == int(want, 16), f"stack word {offset}"

    expected_stack = {int(offset) for offset in entry["stack"]}
    for offset in range(-60, 0, 4):
        if memory.read_word(INITIAL_SP + offset):
            assert offset in expected_stack


def test_breakpoint_stops_at_line_address():
    debugger = build("p3-whileLoop")
    line = 23
    address = debugger.set_source_breakpoint(line)

    event = debugger.run()

    assert event.reason == "breakpoint"
    assert event.address == address
    assert debugger.pc == address
    assert debugger.current_line == line


def test_step_over_jal_returns_to_pc_plus_4():
    debugger = build("p1-function")
    debugger.set_source_breakpoint(18)
    assert debugger.run().reason == "breakpoint"
    jal = debugger.pc

    event = debugger.step_over()

    assert event.reason == "step_over"
    assert debugger.pc == jal + 4
    assert debugger.current_line == 20
    assert debugger.call_stack == []


def test_step_over_recursive_jal_keeps_outer_frame():
    debugger = build("p3-binaryRec")
    debugger.set_source_breakpoint(41)
    assert debugger.run().reason == "breakpoint"
    debugger.step()
    assert len(debugger.call_stack) == 1

    debugger.set_source_breakpoint(16)
    assert debugger.run().reason == "breakpoint"
    assert len(debugger.call_stack) == 1
    jal = debugger.pc
    sp = debugger.state.read_reg(REGISTER_NAME_TO_NUMBER["$sp"])
    debugger.clear_source_breakpoint(16)
    debugger.clear_source_breakpoint(41)

    event = debugger.step_over()

    assert event.reason == "step_over"
    assert debugger.pc == jal + 4
    assert len(debugger.call_stack) == 1
    assert debugger.state.read_reg(REGISTER_NAME_TO_NUMBER["$sp"]) == sp
