from dataclasses import dataclass

from moth.bits import u32
from moth.decode import decode
from moth.interpreter import ExecutionError, Interpreter, StepResult
from moth.interpreter_control import SP, CallFrame
from moth.state import TEXT_START, State

DEFAULT_MAX_STEPS = 1_000_000


@dataclass(frozen=True)
class StopEvent:
    reason: str
    address: int
    steps: int
    last: StepResult | None = None
    error: ExecutionError | None = None


class Debugger:
    def __init__(self, interpreter: Interpreter):
        self.interpreter = interpreter
        self.program = interpreter.program
        self.breakpoints: set[int] = set()
        self._temporary: set[int] = set()
        self._by_address = {i.address: i for i in self.program.instructions}
        self._end = max(self._by_address, default=TEXT_START - 4) + 4
        self._moved = False
        self._inputs = list(interpreter.inputs)

    @property
    def state(self) -> State:
        return self.interpreter.state

    @property
    def pc(self) -> int:
        return self.interpreter.state.pc

    @property
    def call_stack(self) -> list[CallFrame]:
        return self.interpreter.call_stack

    @property
    def output(self) -> str:
        return self.interpreter.output

    @property
    def temporary_breakpoints(self) -> frozenset[int]:
        return frozenset(self._temporary)

    @property
    def halted(self) -> bool:
        return self.interpreter.halted or self.pc == self._end

    @property
    def current_line(self) -> int | None:
        instruction = self._by_address.get(self.pc)
        return None if instruction is None else instruction.line

    def address_for_line(self, line: int) -> int:
        candidates = [i for i in self.program.instructions if i.line >= line]
        if not candidates:
            raise ValueError(f"No instruction on line {line}")
        # A breakpoint requested on a label-only, blank or directive line
        # lands on the next executable line (what editor gutters expect);
        # only a line past the last instruction is rejected above.
        return min(
            candidates, key=lambda instruction: (instruction.line, instruction.address)
        ).address

    def address_for_label(self, label: str) -> int:
        address = self.program.symbols.get(label)
        if address is None:
            raise ValueError(f'Unknown label "{label}"')
        return address

    def set_breakpoint(self, address: int) -> None:
        if address not in self._by_address:
            raise ValueError(f"No instruction at address 0x{address:08X}")
        self.breakpoints.add(address)

    def clear_breakpoint(self, address: int) -> None:
        self.breakpoints.discard(address)

    def set_source_breakpoint(self, line: int) -> int:
        address = self.address_for_line(line)
        self.set_breakpoint(address)
        return address

    def clear_source_breakpoint(self, line: int) -> int:
        address = self.address_for_line(line)
        self.clear_breakpoint(address)
        return address

    def step(self) -> StopEvent:
        self._moved = True
        pc = self.pc
        if self.halted:
            return StopEvent("finished", pc, 0)
        try:
            result = self.interpreter.step()
        except ExecutionError as exc:
            return StopEvent("error", pc, 0, None, exc)
        return StopEvent("step", self.pc, 1, result)

    def step_over(self, max_steps: int = DEFAULT_MAX_STEPS) -> StopEvent:
        self._moved = True
        instruction = self._by_address.get(self.pc)
        if instruction is None or instruction.word is None:
            return self.step()
        try:
            mnemonic = decode(instruction.word).mnemonic
        except ValueError:
            return self.step()
        if mnemonic != "jal":
            return self.step()

        return_address = u32(self.pc + 4)
        return_sp = self.state.read_reg(SP)
        self._temporary.add(return_address)
        try:
            return self._run(max_steps, return_sp)
        finally:
            self._temporary.discard(return_address)

    def run(self, max_steps: int = DEFAULT_MAX_STEPS) -> StopEvent:
        if not self._moved:
            self._moved = True
            if self.pc in self.breakpoints:
                return StopEvent("breakpoint", self.pc, 0)
        return self._run(max_steps, None)

    def reset(self) -> None:
        self.interpreter = Interpreter(self.program, State(), inputs=self._inputs)
        self.breakpoints.clear()
        self._temporary.clear()
        self._moved = False

    def _run(self, max_steps: int, return_sp: int | None) -> StopEvent:
        steps = 0
        last = None
        while True:
            pc = self.pc
            if self.halted:
                return StopEvent("finished", pc, steps, last)
            if steps > 0:
                if pc in self.breakpoints:
                    return StopEvent("breakpoint", pc, steps, last)
                if pc in self._temporary and self.state.read_reg(SP) == return_sp:
                    return StopEvent("step_over", pc, steps, last)
            if steps >= max_steps:
                return StopEvent("max_steps", pc, steps, last)
            try:
                last = self.interpreter.step()
            except ExecutionError as exc:
                return StopEvent("error", pc, steps, last, exc)
            steps += 1
