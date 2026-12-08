"""Every fixture traced through the desktop API and compared with the engine.

The desktop UI displays exactly what MothApi returns, so this pins down the
numbers shown in Run & Debug, Registers and Memory: PC, current line, per-step
counters, every register, the terminal trace and the memory rows (text words,
data bytes) for each fixture in tests/fixtures.
"""

import json
from pathlib import Path

import pytest

from moth.asm import assemble
from moth.debugger import Debugger
from moth.desktop import REGISTER_ORDER, MothApi
from moth.interpreter import Interpreter
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import State

FIXTURES = Path(__file__).parent / "fixtures"

ALL_FIXTURES = (
    sorted(FIXTURES.glob("*.asm"))
    + sorted((FIXTURES / "broken").glob("*.asm"))
    + sorted((FIXTURES / "labs").glob("*.asm"))
)


def _read(path: Path) -> str:
    return path.read_bytes().decode("utf-8-sig")


def _engine_regs(dbg: Debugger) -> dict[str, int]:
    return {
        name: dbg.state.read_reg(REGISTER_NAME_TO_NUMBER[name])
        for name in REGISTER_ORDER
        if name in REGISTER_NAME_TO_NUMBER
    }


@pytest.mark.parametrize(
    "path", ALL_FIXTURES, ids=[str(p.relative_to(FIXTURES)) for p in ALL_FIXTURES]
)
def test_desktop_api_matches_engine_for_fixture(path):
    source = _read(path)
    api = MothApi()
    result = json.loads(api.assemble(source))
    program = assemble(source)

    if program.errors:
        assert result["errors"], "assembler errors must surface in the UI"
        assert [e["line"] for e in result["errors"]] == [e.line for e in program.errors]
        assert result["instructions"] == []
        return

    assert result["errors"] == []
    assert len(result["instructions"]) == len(program.instructions)
    assert [(i["address"], i["line"], i["word"], i["text"]) for i in result["instructions"]] == [
        (i.address, i.line, i.word, i.text) for i in program.instructions
    ]

    state = State()
    state.pc = program.symbols.get("main", state.pc)
    dbg = Debugger(Interpreter(program, state))
    assert result["state"]["pc"] == dbg.pc
    assert result["state"]["registers"] == _engine_regs(dbg)
    rows = {row["address"]: row["bytes"] for row in result["state"]["memory"]}
    for ins in program.instructions:
        address = ins.address - (ins.address % 4)
        assert rows[address] == list((ins.word or 0).to_bytes(4, "little"))
    for address in program.data:
        row = address - (address % 4)
        assert rows[row] == [dbg.state.memory.read_byte(row + i) for i in range(4)]

    trace: list[str] = []
    by_address = {i.address: i for i in program.instructions}
    original_step = dbg.interpreter.step

    def recording_step(*args, **kwargs):
        ins = by_address.get(dbg.pc)
        if ins is not None:
            trace.append(f"[0x{dbg.pc:08x}] {ins.text}")
        return original_step(*args, **kwargs)

    dbg.interpreter.step = recording_step
    previous_trace = 0
    total_steps = 0
    for _ in range(min(len(program.instructions) + 2, 30)):
        snap = json.loads(api.stepOver())
        event = dbg.step_over()
        if event.reason == "error" and "No more input available" in str(event.error):
            assert snap["waitingForInput"] is True
            assert snap["inputService"] == dbg.state.read_reg(2)
            assert json.loads(api.submitInput(9))["waitingForInput"] is False
            dbg.interpreter.inputs.append(9)
            retried = json.loads(api.stepOver())
            dbg.step_over()
            assert retried["waitingForInput"] is False
            assert retried["pc"] == dbg.pc
            assert retried["registers"]["$v0"] == 9
            break
        total_steps += event.steps
        assert snap["pc"] == dbg.pc
        assert snap["steps"] == event.steps
        assert snap["line"] == dbg.current_line
        assert snap["registers"] == _engine_regs(dbg)
        assert snap["trace"] == trace[previous_trace:]
        previous_trace = len(trace)
        if event.reason in ("finished", "breakpoint", "max_steps"):
            break

    assert total_steps >= 1
