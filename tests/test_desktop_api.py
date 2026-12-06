import json

from moth.desktop import MothApi

PROGRAM = "\n".join(
    [
        "        .text",  # line 1
        "        .globl main",  # line 2
        "main:",  # line 3
        "        li $v0, 4",  # line 4 -> 0x00400000
        "        li $a0, 7",  # line 5 -> 0x00400004
        "        add $a0, $a0, $v0",  # line 6 -> 0x00400008
    ]
)


def _assembled_api() -> MothApi:
    api = MothApi()
    result = json.loads(api.assemble(PROGRAM))
    assert result["errors"] == []
    assert len(result["instructions"]) == 3
    return api


def test_step_reports_trace_steps_and_registers():
    api = _assembled_api()

    snap = json.loads(api.step())

    assert snap["status"] == "step"
    assert snap["steps"] == 1
    assert snap["pc"] == 0x00400004
    assert snap["registers"]["$v0"] == 4
    assert len(snap["trace"]) == 1
    assert snap["trace"][0].startswith("[0x00400000] ")
    assert "$v0" in snap["trace"][0]


def test_run_stops_at_breakpoint_with_trace():
    api = _assembled_api()
    json.loads(api.reset())

    bp = json.loads(api.toggleBreakpoint(5))
    assert bp["breakpoints"] == [0x00400004]

    snap = json.loads(api.run())

    assert snap["status"] == "breakpoint"
    assert snap["steps"] == 1
    assert snap["pc"] == 0x00400004
    assert len(snap["trace"]) == 1


def test_reset_restores_initial_state():
    api = _assembled_api()
    json.loads(api.step())

    snap = json.loads(api.reset())

    assert snap["pc"] == 0x00400000
    assert snap["registers"]["$v0"] == 0
    assert snap["trace"] == []


def test_step_over_jal_traces_the_callee():
    api = MothApi()
    result = json.loads(
        api.assemble(
            "\n".join(
                [
                    "        .text",
                    "main:   jal func",
                    "        li $v0, 1",
                    "        j done",
                    "func:   li $t0, 9",
                    "        jr $ra",
                    "done:",
                ]
            )
        )
    )
    assert result["errors"] == []

    snap = json.loads(api.stepOver())

    assert snap["status"] == "step_over"
    assert snap["steps"] == 3
    assert snap["pc"] == 0x00400004
    assert snap["registers"]["$t0"] == 9
    assert len(snap["trace"]) == 3


def test_assemble_reports_errors():
    api = MothApi()
    result = json.loads(api.assemble("        .text\n        bogus $t0\n"))

    assert result["errors"]
    assert result["instructions"] == []
