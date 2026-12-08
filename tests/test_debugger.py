from pathlib import Path

import pytest

from moth.asm import assemble
from moth.debugger import Debugger
from moth.interpreter import Interpreter
from moth.interpreter_control import CallFrame
from moth.registers import REGISTER_NAME_TO_NUMBER
from moth.state import INITIAL_SP, TEXT_START, State

FIXTURES = Path(__file__).parent / "fixtures"


def build(name):
    program = assemble((FIXTURES / name).read_text())
    assert program.errors == []
    return Debugger(Interpreter(program, State()))


def reg(debugger, name):
    return debugger.state.read_reg(REGISTER_NAME_TO_NUMBER[name])


def line_address(debugger, line):
    return min(i.address for i in debugger.program.instructions if i.line == line)


def jal_address(debugger, nth=0):
    jals = [i for i in debugger.program.instructions if i.mnemonic == "jal"]
    return jals[nth].address


def test_source_breakpoint_stops_at_address_of_line():
    debugger = build("loop.asm")
    returned = debugger.set_source_breakpoint(4)
    event = debugger.run()
    assert event.reason == "breakpoint"
    assert returned == line_address(debugger, 4)
    assert debugger.pc == line_address(debugger, 4)
    assert debugger.current_line == 4


def test_breakpoint_hit_on_every_loop_iteration():
    debugger = build("loop.asm")
    debugger.set_source_breakpoint(4)
    seen = []
    for _ in range(5):
        event = debugger.run()
        assert event.reason == "breakpoint"
        seen.append(reg(debugger, "$t1"))
    assert seen == [5, 4, 3, 2, 1]


def test_run_without_breakpoints_finishes():
    debugger = build("loop.asm")
    event = debugger.run()
    assert event.reason == "finished"
    assert debugger.halted
    assert reg(debugger, "$t0") == 15


def test_run_leaves_a_breakpoint_at_current_pc():
    debugger = build("loop.asm")
    debugger.set_source_breakpoint(3)
    debugger.run()
    first = debugger.pc
    event = debugger.run()
    assert event.reason == "breakpoint"
    assert event.steps > 0
    assert debugger.pc == first


def test_step_executes_one_instruction_even_on_a_breakpoint():
    debugger = build("loop.asm")
    debugger.set_source_breakpoint(3)
    debugger.run()
    start = debugger.pc
    event = debugger.step()
    assert event.reason == "step"
    assert event.steps == 1
    assert debugger.pc == start + 4


def test_clear_breakpoint():
    debugger = build("loop.asm")
    address = debugger.set_source_breakpoint(4)
    debugger.clear_breakpoint(address)
    assert debugger.run().reason == "finished"


def test_clear_source_breakpoint():
    debugger = build("loop.asm")
    debugger.set_source_breakpoint(4)
    debugger.clear_source_breakpoint(4)
    assert debugger.breakpoints == set()


def test_breakpoint_on_bad_address_is_rejected():
    debugger = build("loop.asm")
    with pytest.raises(ValueError):
        debugger.set_breakpoint(0x12345678)


def test_source_breakpoint_on_empty_line_is_rejected():
    debugger = build("loop.asm")
    with pytest.raises(ValueError):
        debugger.set_source_breakpoint(7)


def test_source_breakpoint_on_label_only_line_maps_to_next_instruction():
    program = assemble(".text\nmain:\nloop:\n    addi $t0, $t0, -1\n    bne $t0, $zero, loop\n")
    assert program.errors == []
    debugger = Debugger(Interpreter(program, State()))
    # Line 3 is the label-only "loop:" line; the breakpoint lands on line 4.
    assert debugger.set_source_breakpoint(3) == line_address(debugger, 4)
    event = debugger.run()
    assert event.reason == "breakpoint"
    assert debugger.current_line == 4


def test_run_stops_at_max_steps():
    program = assemble((FIXTURES / "spin.asm").read_text())
    debugger = Debugger(Interpreter(program, State()))
    event = debugger.run(max_steps=50)
    assert event.reason == "max_steps"
    assert event.steps == 50


def test_step_over_jal_lands_on_pc_plus_4():
    debugger = build("calls.asm")
    debugger.step()
    jal = debugger.pc
    assert jal == jal_address(debugger, 0)
    event = debugger.step_over()
    assert event.reason == "step_over"
    assert debugger.pc == jal + 4
    assert reg(debugger, "$v0") == 6
    assert debugger.call_stack == []


def test_step_over_removes_temporary_breakpoint():
    debugger = build("calls.asm")
    debugger.step()
    debugger.set_breakpoint(TEXT_START)
    debugger.step_over()
    assert debugger.breakpoints == {TEXT_START}
    assert debugger.temporary_breakpoints == frozenset()


def test_step_over_keeps_user_breakpoint_on_return_address():
    debugger = build("calls.asm")
    debugger.step()
    return_address = debugger.pc + 4
    debugger.set_breakpoint(return_address)
    debugger.step_over()
    assert debugger.pc == return_address
    assert return_address in debugger.breakpoints


def test_step_over_on_normal_instruction_is_a_single_step():
    debugger = build("calls.asm")
    event = debugger.step_over()
    assert event.reason == "step"
    assert debugger.pc == TEXT_START + 4


def test_step_over_stops_on_breakpoint_inside_callee():
    debugger = build("calls.asm")
    debugger.step()
    inner = debugger.set_source_breakpoint(8)
    event = debugger.step_over()
    assert event.reason == "breakpoint"
    assert debugger.pc == inner
    assert len(debugger.call_stack) == 1
    assert debugger.temporary_breakpoints == frozenset()


def test_step_over_recursive_call_waits_for_the_outer_return():
    debugger = build("recursion.asm")
    debugger.step()
    jal = debugger.pc
    event = debugger.step_over()
    assert event.reason == "step_over"
    assert debugger.pc == jal + 4
    assert debugger.call_stack == []
    assert reg(debugger, "$sp") == INITIAL_SP


def test_call_stack_records_return_address_label_and_sp():
    debugger = build("calls.asm")
    debugger.step()
    jal = debugger.pc
    debugger.step()
    assert debugger.call_stack == [
        CallFrame(jal + 4, "double", INITIAL_SP),
    ]
    debugger.run()
    assert debugger.call_stack == []


def test_call_stack_grows_with_recursion():
    debugger = build("recursion.asm")
    debugger.set_source_breakpoint(6)
    depths = []
    for _ in range(4):
        debugger.run()
        depths.append(len(debugger.call_stack))
    assert depths == [1, 2, 3, 4]


def test_step_into_jal_enters_callee():
    debugger = build("calls.asm")
    debugger.step()
    debugger.step()
    assert debugger.pc == debugger.address_for_label("double")


def test_reset_restores_initial_machine():
    debugger = build("loop.asm")
    debugger.set_source_breakpoint(4)
    debugger.run()
    debugger.step()
    debugger.reset()
    assert debugger.pc == TEXT_START
    assert reg(debugger, "$t0") == 0
    assert reg(debugger, "$t1") == 0
    assert debugger.breakpoints == set()
    assert debugger.call_stack == []
    assert debugger.output == ""
    assert not debugger.halted


def test_reset_after_finish_can_run_again():
    debugger = build("loop.asm")
    assert debugger.run().reason == "finished"
    debugger.reset()
    assert debugger.run().reason == "finished"
    assert reg(debugger, "$t0") == 15


def test_reset_keeps_the_input_list():
    program = assemble(
        """
        addi $v0, $zero, 5
        syscall
        move $t0, $v0
        addi $v0, $zero, 10
        syscall
        """
    )
    assert program.errors == []

    debugger = Debugger(Interpreter(program, State(), inputs=[7]))
    assert debugger.run().reason == "finished"
    assert reg(debugger, "$t0") == 7

    debugger.reset()
    assert debugger.run().reason == "finished"
    assert reg(debugger, "$t0") == 7


def test_step_after_finish_reports_finished():
    debugger = build("loop.asm")
    debugger.run()
    assert debugger.step().reason == "finished"


def test_execution_error_is_reported_not_raised():
    program = assemble("addi $t0, $zero, 1\nlw $t1, 2($t0)\n")
    assert program.errors == []
    debugger = Debugger(Interpreter(program, State()))
    event = debugger.run()
    assert event.reason == "error"
    assert event.error is not None
    assert event.address == TEXT_START + 4


def test_program_end_is_finished_without_error():
    debugger = build("loop.asm")
    event = debugger.run()
    assert event.reason == "finished"
    assert event.error is None
    assert debugger.pc == max(i.address for i in debugger.program.instructions) + 4


def test_jump_to_invalid_address_is_an_error_not_finished():
    program = assemble("addi $t0, $zero, 0x1234\njr $t0\n")
    assert program.errors == []
    debugger = Debugger(Interpreter(program, State()))
    event = debugger.run()
    assert event.reason == "error"
    assert event.error is not None
    assert debugger.pc == 0x1234
    assert not debugger.halted


def test_step_after_invalid_jump_reports_error():
    program = assemble("addi $t0, $zero, 0x1234\njr $t0\n")
    debugger = Debugger(Interpreter(program, State()))
    debugger.run()
    assert debugger.step().reason == "error"


def test_step_over_when_callee_returns_through_another_register():
    debugger = build("jr_other.asm")
    jal = debugger.pc
    event = debugger.step_over()
    assert event.reason == "step_over"
    assert debugger.pc == jal + 4
    assert reg(debugger, "$t1") == 0


def test_step_over_inside_a_loop_does_not_leave_a_stale_stop():
    debugger = build("loopcall.asm")
    debugger.step()
    jal = debugger.pc
    assert debugger.step_over().reason == "step_over"
    assert debugger.pc == jal + 4
    assert debugger.temporary_breakpoints == frozenset()
    assert debugger.run().reason == "finished"
    assert reg(debugger, "$s0") == 0


def test_breakpoint_on_first_instruction_stops_before_executing_it():
    debugger = build("loop.asm")
    debugger.set_breakpoint(TEXT_START)
    event = debugger.run()
    assert event.reason == "breakpoint"
    assert event.steps == 0
    assert debugger.pc == TEXT_START
    assert debugger.run().reason == "finished"


def test_entry_breakpoint_applies_again_after_reset():
    debugger = build("loop.asm")
    debugger.set_breakpoint(TEXT_START)
    debugger.run()
    debugger.reset()
    debugger.set_breakpoint(TEXT_START)
    assert debugger.run().reason == "breakpoint"


def test_stepping_off_the_entry_breakpoint_then_run_does_not_restop():
    debugger = build("loop.asm")
    debugger.set_breakpoint(TEXT_START)
    debugger.step()
    debugger.reset()
    debugger.step()
    debugger.set_breakpoint(TEXT_START)
    assert debugger.run().reason == "finished"
