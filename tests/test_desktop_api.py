import json
import subprocess
import time

from moth.desktop import MothApi, _scan_project_files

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


def _wait_for_run(api: MothApi) -> dict:
    for _ in range(500):
        snap = json.loads(api.getState())
        if snap["status"] != "running":
            return snap
        time.sleep(0.01)
    raise AssertionError("run did not finish in time")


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

    started = json.loads(api.run())
    assert started["status"] == "running"

    snap = _wait_for_run(api)

    assert snap["status"] == "breakpoint"
    assert snap["steps"] == 1
    assert snap["pc"] == 0x00400004
    assert len(snap["trace"]) == 1


def test_run_to_line_stops_at_target_line():
    api = _assembled_api()

    started = json.loads(api.runToLine(5))
    assert started["status"] == "running"

    snap = _wait_for_run(api)

    assert snap["status"] == "paused"
    assert snap["error"] is None
    assert snap["line"] == 5
    assert snap["pc"] == 0x00400004
    # Line 4 executed, the target line itself not yet.
    assert snap["registers"]["$v0"] == 4
    assert snap["registers"]["$a0"] == 0


def test_toggle_breakpoint_ignores_non_integer_lines():
    api = _assembled_api()

    for bad in ("x", None, -1, 2.5, True):
        snap = json.loads(api.toggleBreakpoint(bad))
        assert snap["breakpoints"] == []

    snap = json.loads(api.toggleBreakpoint(5))
    assert snap["breakpoints"] == [0x00400004]


def test_run_to_line_ignores_non_integer_lines():
    api = _assembled_api()

    for bad in ("x", None, -1, 2.5, True):
        snap = json.loads(api.runToLine(bad))
        assert snap["status"] != "running"
        assert snap["pc"] == 0x00400000


def test_run_to_line_on_label_line_stops_at_next_instruction():
    api = _assembled_api()

    started = json.loads(api.runToLine(3))
    assert started["status"] == "running"

    snap = _wait_for_run(api)

    assert snap["status"] == "paused"
    assert snap["error"] is None
    assert snap["pc"] == 0x00400000
    assert snap["line"] == 4
    assert snap["registers"]["$v0"] == 0


def test_run_to_line_past_last_instruction_returns_error():
    api = _assembled_api()

    snap = json.loads(api.runToLine(99))

    assert snap["status"] == "error"
    assert "99" in snap["error"]
    assert snap["pc"] == 0x00400000


def test_set_breakpoints_dedupes_lines_to_one_address():
    api = _assembled_api()

    snap = json.loads(api.setBreakpoints([3, 4]))
    assert snap["breakpoints"] == [0x00400000]

    snap = json.loads(api.setBreakpoints([5]))
    assert snap["breakpoints"] == [0x00400004]

    snap = json.loads(api.setBreakpoints([]))
    assert snap["breakpoints"] == []


def test_run_again_after_finish_restarts_and_hits_breakpoint():
    api = _assembled_api()

    json.loads(api.run())
    snap = _wait_for_run(api)
    assert snap["status"] == "finished"

    json.loads(api.toggleBreakpoint(5))
    started = json.loads(api.run())
    assert started["status"] == "running"

    snap = _wait_for_run(api)
    assert snap["status"] == "breakpoint"
    assert snap["steps"] == 1
    assert snap["pc"] == 0x00400004
    assert snap["registers"]["$v0"] == 4
    assert snap["breakpoints"] == [0x00400004]


def test_system_theme_reports_light_or_dark():
    assert MothApi().getSystemTheme() in {"dark", "light"}


def test_run_after_runtime_error_restarts():
    api = MothApi()
    source = "        .text\nmain:\n        li $v0, 999\n        syscall\n"
    result = json.loads(api.assemble(source))
    assert result["errors"] == []

    json.loads(api.run())
    snap = _wait_for_run(api)
    assert snap["status"] == "error"

    # A restart lands back on the entry breakpoint instead of replaying the
    # failing syscall.
    json.loads(api.setBreakpoints([3]))
    json.loads(api.run())
    snap = _wait_for_run(api)
    assert snap["status"] == "breakpoint"
    assert snap["pc"] == 0x00400000
    assert snap["steps"] == 0


def test_step_during_run_returns_running_snapshot():
    api = MothApi()
    result = json.loads(api.assemble(".text\nmain:\nloop:\n    j loop\n"))
    assert result["errors"] == []

    started = json.loads(api.run())
    assert started["status"] == "running"

    snap = json.loads(api.step())
    assert snap["status"] == "running"

    json.loads(api.stop())
    snap = _wait_for_run(api)
    assert snap["status"] == "stopped"


def test_space_reservation_does_not_bloat_snapshot():
    api = MothApi()
    result = json.loads(
        api.assemble(".data\nbuf: .space 262144\n.text\nmain:\n    li $v0, 10\n    syscall\n")
    )
    assert result["errors"] == []

    raw = api.getState()
    assert len(raw) < 50_000
    snap = json.loads(raw)
    assert snap["registers"]["$v0"] == 0


def test_written_space_buffer_rows_appear_in_snapshot():
    api = MothApi()
    result = json.loads(
        api.assemble(
            ".data\nbuf: .space 64\n.text\nmain:\n"
            "    li $t0, 0xAABBCCDD\n    la $t1, buf\n    sw $t0, 4($t1)\n"
            "    li $v0, 10\n    syscall\n"
        )
    )
    assert result["errors"] == []

    json.loads(api.run())
    snap = _wait_for_run(api)

    assert snap["status"] == "finished"
    rows = {row["address"]: row["bytes"] for row in snap["memory"]}
    assert rows[0x10010004] == [0xDD, 0xCC, 0xBB, 0xAA]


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


JAL_PROGRAM = "\n".join(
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


def test_step_into_and_step_out_jal():
    api = MothApi()
    assert json.loads(api.assemble(JAL_PROGRAM))["errors"] == []

    into = json.loads(api.stepInto())

    assert into["status"] == "step"
    assert into["steps"] == 1
    assert into["pc"] == 0x0040000C
    assert into["trace"][0].startswith("[0x00400000] jal")

    out = json.loads(api.stepOut())

    assert out["status"] == "step_out"
    assert out["steps"] == 2
    assert out["pc"] == 0x00400004
    assert out["registers"]["$t0"] == 9


def test_run_without_debugging_ignores_then_restores_breakpoints():
    api = _assembled_api()
    json.loads(api.toggleBreakpoint(5))

    json.loads(api.runWithoutDebugging())
    snap = _wait_for_run(api)

    assert snap["status"] == "finished"
    assert snap["steps"] == 3
    assert snap["breakpoints"] == [0x00400004]


def test_threaded_run_can_be_stopped():
    api = MothApi()
    result = json.loads(api.assemble("        .text\nmain:   j main\n"))
    assert result["errors"] == []

    started = json.loads(api.run())
    assert started["status"] == "running"
    json.loads(api.stop())

    snap = _wait_for_run(api)

    assert snap["status"] == "stopped"
    assert snap["steps"] > 0


def test_syscall_inputs_are_consumed():
    api = MothApi()
    source = "\n".join(
        [
            "        .text",
            "main:   li $v0, 5",
            "        syscall",
            "        move $a0, $v0",
            "        li $v0, 1",
            "        syscall",
            "        li $v0, 10",
            "        syscall",
        ]
    )
    result = json.loads(api.assemble(source, [42]))
    assert result["errors"] == []

    json.loads(api.run())
    snap = _wait_for_run(api)

    assert snap["status"] == "finished"
    assert snap["output"] == "42"


def test_run_waits_for_input_and_resumes_after_submit():
    api = MothApi()
    source = "\n".join(
        [
            "        .text",
            "main:   li $v0, 5",
            "        syscall",
            "        move $a0, $v0",
            "        li $v0, 1",
            "        syscall",
            "        li $v0, 10",
            "        syscall",
        ]
    )
    assert json.loads(api.assemble(source))["errors"] == []

    json.loads(api.run())
    waiting = _wait_for_run(api)

    assert waiting["status"] == "input"
    assert waiting["waitingForInput"] is True
    assert waiting["inputService"] == 5
    assert waiting["output"] == ""

    submitted = json.loads(api.submitInput(42))
    assert submitted["waitingForInput"] is False

    json.loads(api.run())
    snap = _wait_for_run(api)

    assert snap["status"] == "finished"
    assert snap["output"] == "42"
    assert snap["waitingForInput"] is False


def test_step_waits_for_input_then_retries_syscall():
    api = MothApi()
    source = "\n".join(
        [
            "        .text",
            "main:   li $v0, 5",
            "        syscall",
            "        li $v0, 10",
            "        syscall",
        ]
    )
    assert json.loads(api.assemble(source))["errors"] == []
    json.loads(api.step())  # li $v0, 5

    waiting = json.loads(api.step())  # syscall with no input queued

    assert waiting["status"] == "input"
    assert waiting["waitingForInput"] is True
    assert waiting["inputService"] == 5
    assert waiting["pc"] == 0x00400004

    json.loads(api.submitInput(7))
    retried = json.loads(api.step())

    assert retried["status"] == "step"
    assert retried["registers"]["$v0"] == 7
    assert retried["pc"] == 0x00400008


def test_starts_at_main_when_declared_and_reset_keeps_entry():
    api = MothApi()
    source = "\n".join(
        [
            "        .text",
            "helper: li $t0, 1",
            "        jr $ra",
            "main:   li $v0, 10",
            "        syscall",
        ]
    )
    result = json.loads(api.assemble(source))

    assert result["errors"] == []
    assert result["state"]["pc"] == 0x00400008  # main, not helper

    stepped = json.loads(api.step())
    assert stepped["pc"] == 0x0040000C

    reset = json.loads(api.reset())
    assert reset["pc"] == 0x00400008


def test_return_from_main_to_zero_reads_as_finished():
    api = MothApi()
    assert json.loads(api.assemble("        .text\nmain:   jr $ra\n"))["errors"] == []

    json.loads(api.step())  # jr $ra -> pc 0
    snap = json.loads(api.step())  # no instruction at 0

    assert snap["status"] == "finished"
    assert snap["error"] is None


def test_save_file_writes_to_disk(tmp_path):
    api = MothApi()
    target = tmp_path / "prog.asm"

    res = json.loads(api.saveFile(str(target), "        li $v0, 1\n"))

    assert not res.get("cancelled")
    assert res["name"] == "prog.asm"
    assert target.read_text(encoding="utf-8") == "        li $v0, 1\n"
    # Without a window (tests/headless) the dialog is reported as cancelled.
    assert json.loads(api.openFile())["cancelled"] is True


def test_show_dialog_uses_subprocess(monkeypatch):
    api = MothApi()
    api._window = object()
    seen = {}

    def fake_run(args, **kwargs):
        seen["args"] = args
        return subprocess.CompletedProcess(
            args, 0, stdout="/tmp/مجلد/prog.asm\n".encode(), stderr=b""
        )

    monkeypatch.setattr("moth.desktop.subprocess.run", fake_run)

    assert api._show_dialog(10) == ("/tmp/مجلد/prog.asm",)
    assert "open" in seen["args"]

    monkeypatch.setattr(
        "moth.desktop.subprocess.run",
        lambda args, **kwargs: subprocess.CompletedProcess(args, 0, stdout="", stderr=""),
    )
    assert api._show_dialog(20) is None


def test_scan_project_files_skips_noise(tmp_path):
    root = tmp_path / "proj"
    (root / "src").mkdir(parents=True)
    (root / "main.asm").write_text("        li $v0, 1\n", encoding="utf-8")
    (root / "src" / "util.txt").write_text("notes\n", encoding="utf-8")
    (root / "node_modules").mkdir()
    (root / "node_modules" / "skip.asm").write_text("bogus\n", encoding="utf-8")
    (root / "pic.png").write_bytes(b"\x89PNG")

    files = _scan_project_files(root)

    assert {entry["relative"] for entry in files} == {"main.asm", "src/util.txt"}
    # Without a window (tests/headless) the folder dialog is cancelled.
    assert json.loads(MothApi().openFolder())["cancelled"] is True


def test_memory_rows_include_text_and_stack():
    api = _assembled_api()

    snap = json.loads(api.reset())
    addresses = {row["address"] for row in snap["memory"]}

    assert 0x00400000 in addresses
    assert any(addr >= 0x7FF00000 for addr in addresses)


def test_assemble_reports_errors():
    api = MothApi()
    result = json.loads(api.assemble("        .text\n        bogus $t0\n"))

    assert result["errors"]
    assert result["instructions"] == []
