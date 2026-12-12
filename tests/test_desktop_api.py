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


def _step_until_pc(api: MothApi, pc: int) -> dict:
    for _ in range(100):
        snap = json.loads(api.step())
        if snap["pc"] == pc:
            return snap
    raise AssertionError(f"did not reach pc {pc:#010x}")


def _step_out_done(api: MothApi) -> dict:
    # Step Out runs on a thread (immediate "running" snapshot) except for
    # the no-call-stack fallback, which stays synchronous.
    started = json.loads(api.stepOut())
    if started["status"] != "running":
        return started
    return _wait_for_run(api)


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

    out = _step_out_done(api)

    assert out["status"] == "step_out"
    assert out["steps"] == 2
    assert out["pc"] == 0x00400004
    assert out["registers"]["$t0"] == 9


NESTED_JAL_PROGRAM = "\n".join(
    [
        "        .text",
        "main:",
        "        addi $sp, $sp, -4",  # 0x00400000
        "        sw $ra, 0($sp)",  # 0x00400004
        "        jal outer",  # 0x00400008
        "        lw $ra, 0($sp)",  # 0x0040000c
        "        addi $sp, $sp, 4",
        "        li $v0, 10",
        "        syscall",
        "outer:",
        "        addi $sp, $sp, -4",  # 0x0040001c
        "        sw $ra, 0($sp)",  # 0x00400020
        "        jal inner",  # 0x00400024
        "        lw $ra, 0($sp)",  # 0x00400028
        "        addi $sp, $sp, 4",
        "        jr $ra",
        "inner:",
        "        li $t0, 1",  # 0x00400034
        "        jr $ra",
    ]
)


def test_snapshot_tracks_nested_call_stack():
    api = MothApi()
    assert json.loads(api.assemble(NESTED_JAL_PROGRAM))["errors"] == []

    snap = json.loads(api.reset())
    assert snap["currentLabel"] == "main"
    assert snap["callStack"] == []

    snap = _step_until_pc(api, 0x0040001C)
    assert snap["currentLabel"] == "outer"
    assert [frame["label"] for frame in snap["callStack"]] == ["main"]
    assert snap["callStack"][0]["returnAddress"] == 0x0040000C
    assert snap["callStack"][0]["savedSp"] == snap["registers"]["$sp"]
    assert set(snap["callStack"][0]) == {"label", "returnAddress", "savedSp"}

    snap = _step_until_pc(api, 0x00400034)
    assert snap["currentLabel"] == "inner"
    assert [frame["label"] for frame in snap["callStack"]] == ["main", "outer"]
    assert [frame["returnAddress"] for frame in snap["callStack"]] == [0x0040000C, 0x00400028]
    assert snap["callStack"][1]["savedSp"] == snap["registers"]["$sp"]

    snap = _step_until_pc(api, 0x00400028)
    assert snap["currentLabel"] == "outer"
    assert [frame["label"] for frame in snap["callStack"]] == ["main"]

    snap = _step_until_pc(api, 0x0040000C)
    assert snap["currentLabel"] == "main"
    assert snap["callStack"] == []


def test_reset_clears_snapshot_call_stack():
    api = MothApi()
    assert json.loads(api.assemble(NESTED_JAL_PROGRAM))["errors"] == []

    _step_until_pc(api, 0x00400034)
    snap = json.loads(api.reset())

    assert snap["pc"] == 0x00400000
    assert snap["currentLabel"] == "main"
    assert snap["callStack"] == []
    assert snap["registers"]["$t0"] == 0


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


def test_scan_project_files_lists_everything_but_skips_noise_dirs(tmp_path):
    root = tmp_path / "proj"
    (root / "src").mkdir(parents=True)
    (root / "main.asm").write_text("        li $v0, 1\n", encoding="utf-8")
    (root / "src" / "util.txt").write_text("notes\n", encoding="utf-8")
    (root / "node_modules").mkdir()
    (root / "node_modules" / "skip.asm").write_text("bogus\n", encoding="utf-8")
    (root / "pic.png").write_bytes(b"\x89PNG")

    files = _scan_project_files(root)

    by_name = {entry["relative"]: entry for entry in files}
    assert set(by_name) == {"main.asm", "src/util.txt", "pic.png"}
    assert by_name["pic.png"]["binary"] is False
    assert "content" not in by_name["pic.png"]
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


JR_PROGRAM = "\n".join(
    [
        "        .text",
        "        .globl main",
        "main:",
        "        li $t0, 42",
        "        li $v0, 1",
        "        move $a0, $t0",
        "        syscall",
        "        jr $ra",
    ]
)

MEMORY_PROGRAM = "\n".join(
    [
        "        .data",
        "arr:    .word 10, 20, 30",
        "        .text",
        "        .globl main",
        "main:",
        "        la $t0, arr",
        "        lw $t1, 4($t0)",
        "        li $t2, 99",
        "        sw $t2, 8($t0)",
        "        lb $t3, 0($t0)",
        "        li $t4, 65",
        "        sb $t4, 1($t0)",
        "        lw $t5, 0($t0)",
        "        li $v0, 10",
        "        syscall",
    ]
)


def test_run_again_after_top_level_jr_ra_restarts():
    # A top-level jr $ra finishes at pc=0 without halting; the next Run must
    # restart and re-execute instead of executing zero instructions at 0.
    api = MothApi()
    result = json.loads(api.assemble(JR_PROGRAM))
    assert result["errors"] == []

    api.run()
    first = _wait_for_run(api)
    assert first["status"] == "finished"
    assert first["pc"] == 0
    assert first["steps"] == 5
    assert first["output"] == "42"

    api.run()
    second = _wait_for_run(api)
    assert second["status"] == "finished"
    assert second["steps"] == 5
    assert second["registers"]["$t0"] == 42
    assert second["output"] == "42"


def test_step_out_nested_returns_through_callers():
    program = "\n".join(
        [
            "        .text",
            "        .globl main",
            "main:",
            "        li $a0, 10",
            "        li $a1, 20",
            "        jal calculate_sum",
            "        li $v0, 10",
            "        syscall",
            "calculate_sum:",
            "        addiu $sp, $sp, -8",
            "        sw $ra, 4($sp)",
            "        sw $a0, 0($sp)",
            "        jal add_numbers",
            "        lw $a0, 0($sp)",
            "        lw $ra, 4($sp)",
            "        addiu $sp, $sp, 8",
            "        jr $ra",
            "add_numbers:",
            "        add $v0, $a0, $a1",
            "        jr $ra",
        ]
    )
    api = MothApi()
    assert json.loads(api.assemble(program))["errors"] == []

    json.loads(api.stepInto())  # li $a0
    json.loads(api.stepInto())  # li $a1
    snap = json.loads(api.stepInto())  # jal -> calculate_sum
    assert snap["line"] == 10
    for _ in range(3):
        snap = json.loads(api.stepInto())  # addiu, sw $ra, sw $a0
    snap = json.loads(api.stepInto())  # jal -> add_numbers
    assert snap["line"] == 19
    assert [f["label"] for f in snap["callStack"]] == ["main", "calculate_sum"]

    snap = _step_out_done(api)
    assert snap["line"] == 14
    assert snap["registers"]["$v0"] == 30
    assert [f["label"] for f in snap["callStack"]] == ["main"]

    snap = _step_out_done(api)
    assert snap["line"] == 7
    assert snap["registers"]["$sp"] == 0x7FFFFFFC
    assert snap["callStack"] == []


def test_memory_instructions_and_reset_restores_data():
    api = MothApi()
    assert json.loads(api.assemble(MEMORY_PROGRAM))["errors"] == []

    snap = None
    for _ in range(9):  # la x2 (pseudo), lw, li, sw, lb, li, sb, lw
        snap = json.loads(api.stepInto())
    regs = snap["registers"]
    assert regs["$t0"] == 0x10010000
    assert regs["$t1"] == 20
    assert regs["$t3"] == 10
    assert regs["$t5"] == 0x0000410A  # bytes 0A 41 00 00 after sb of 'A'

    rows = {row["address"]: row["bytes"] for row in snap["memory"]}
    assert rows[0x10010000] == [10, 65, 0, 0]
    assert rows[0x10010008] == [99, 0, 0, 0]

    snap = json.loads(api.reset())
    rows = {row["address"]: row["bytes"] for row in snap["memory"]}
    assert rows[0x10010000] == [10, 0, 0, 0]
    assert rows[0x10010008] == [30, 0, 0, 0]
    assert snap["registers"]["$t5"] == 0


def test_lb_sign_extends_through_api():
    program = "\n".join(
        [
            "        .data",
            "buf:    .space 4",
            "        .text",
            "        .globl main",
            "main:",
            "        la $t0, buf",
            "        li $t4, -1",
            "        sb $t4, 0($t0)",
            "        lb $t1, 0($t0)",
            "        li $v0, 10",
            "        syscall",
        ]
    )
    api = MothApi()
    assert json.loads(api.assemble(program))["errors"] == []

    snap = None
    for _ in range(5):  # la x2 (pseudo), li, sb, lb
        snap = json.loads(api.stepInto())
    assert snap["registers"]["$t1"] == 0xFFFFFFFF


def test_toggle_breakpoint_off_clears_engine_breakpoint():
    api = _assembled_api()

    on = json.loads(api.toggleBreakpoint(5))
    assert on["breakpoints"] == [0x00400004]

    off = json.loads(api.toggleBreakpoint(5))
    assert off["breakpoints"] == []


def test_run_print_string_syscall_output():
    program = "\n".join(
        [
            "        .data",
            'msg:    .asciiz "Result: "',
            "        .text",
            "        .globl main",
            "main:",
            "        li $t0, 7",
            "        li $t1, 5",
            "        add $t2, $t0, $t1",
            "        sub $t3, $t0, $t1",
            "        mul $t4, $t2, $t3",
            "        li $v0, 4",
            "        la $a0, msg",
            "        syscall",
            "        li $v0, 1",
            "        move $a0, $t4",
            "        syscall",
            "        li $v0, 10",
            "        syscall",
        ]
    )
    api = MothApi()
    assert json.loads(api.assemble(program))["errors"] == []

    api.run()
    snap = _wait_for_run(api)

    assert snap["status"] == "finished"
    assert snap["output"] == "Result: 24"
    assert snap["registers"]["$t2"] == 12
    assert snap["registers"]["$t3"] == 2
    assert snap["registers"]["$t4"] == 24


def test_step_out_clobbered_ra_stops_with_error():
    # The callee overwrites $ra with its own address and jumps to itself:
    # Step Out can never reach the caller. The repeated pc/register/depth
    # state proves the cycle, so it must stop fast with a clear error
    # (not spin to the step cap, and not claim success).
    program = "\n".join(
        [
            "        .text",
            "        .globl main",
            "main:",
            "        jal f",
            "        li $v0, 10",
            "        syscall",
            "f:",
            "        li $ra, 0x0040000C",
            "        jr $ra",
        ]
    )
    api = MothApi()
    assert json.loads(api.assemble(program))["errors"] == []

    into = json.loads(api.stepInto())
    assert into["pc"] == 0x0040000C
    assert [f["label"] for f in into["callStack"]] == ["main"]

    started = json.loads(api.stepOut())
    assert started["status"] == "running"

    snap = _wait_for_run(api)
    assert snap["status"] == "error"
    assert "repeating cycle" in snap["error"]
    assert snap["steps"] < 100


def test_tail_call_keeps_only_real_frames():
    # A tail jump (j, not jal) pushes no frame: while executing in b the
    # snapshot must show only the real caller (main), never a frame for a.
    program = "\n".join(
        [
            "        .text",
            "        .globl main",
            "main:",
            "        jal a",
            "        li $v0, 10",
            "        syscall",
            "a:",
            "        j b",
            "b:",
            "        li $t0, 3",
            "        jr $ra",
        ]
    )
    api = MothApi()
    assert json.loads(api.assemble(program))["errors"] == []

    json.loads(api.stepInto())  # jal a
    snap = json.loads(api.stepInto())  # j b
    assert snap["currentLabel"] == "b"
    assert [f["label"] for f in snap["callStack"]] == ["main"]

    snap = _step_out_done(api)
    assert snap["line"] == 5
    assert snap["registers"]["$t0"] == 3
    assert snap["callStack"] == []


def test_jalr_is_rejected_at_assemble():
    api = MothApi()
    result = json.loads(api.assemble("        .text\nmain:\n        jalr $t9\n"))
    assert result["errors"]
    assert result["instructions"] == []


def test_space_zero_rows_visible_in_snapshot():
    api = MothApi()
    result = json.loads(
        api.assemble(".data\nbuf: .space 64\n.text\nmain:\n    li $v0, 10\n    syscall\n")
    )
    assert result["errors"] == []

    snap = json.loads(api.getState())
    rows = {row["address"]: row["bytes"] for row in snap["memory"]}
    for offset in range(0, 64, 4):
        assert rows[0x10010000 + offset] == [0, 0, 0, 0]


def test_space_truncation_flag_and_row_budget():
    # Small reservations are fully visible and untruncated; a reservation
    # larger than the row budget is capped and flagged so the panel can
    # show that the display is partial.
    api = MothApi()
    small = json.loads(
        api.assemble(".data\nbuf: .space 64\n.text\nmain:\n    li $v0, 10\n    syscall\n")
    )
    assert small["errors"] == []
    assert small["state"]["memoryTruncated"] is False

    api = MothApi()
    big = json.loads(
        api.assemble(".data\nbuf: .space 4096\n.text\nmain:\n    li $v0, 10\n    syscall\n")
    )
    assert big["errors"] == []
    assert big["state"]["memoryTruncated"] is True
    reserved = [r for r in big["state"]["memory"] if 0x10010000 <= r["address"] < 0x10010000 + 4096]
    assert len(reserved) == 512
