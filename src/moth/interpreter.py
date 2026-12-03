"""Single-cycle interpreter: fetch, decode, execute one instruction."""

from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
from types import MappingProxyType

from moth.bits import u32
from moth.decode import decode
from moth.interpreter_control import CONTROL_MNEMONICS, execute_control
from moth.memory import AlignmentError
from moth.state import State
from moth.syscalls import execute_syscall

_INT32_MIN = -0x80000000  # -2147483648
_INT32_MAX = 0x7FFFFFFF  #  2147483647


class ExecutionError(Exception):
    """Raised when step() meets an instruction it cannot run."""

    def __init__(self, address: int, word: int | None, reason: str):
        self.address = address
        self.word = word
        self.reason = reason
        shown = "None" if word is None else f"0x{word:08X}"
        super().__init__(f"{reason} at address 0x{address:08X} (word {shown})")


class ArithmeticOverflowError(ExecutionError):
    """Raised on signed integer overflow in add, sub, or addi."""

    def __init__(self, address: int, word: int | None):
        super().__init__(address, word, "Arithmetic overflow")


# Layers to keep before folding them into one copy. Lookups walk at most this many.
_MEMORY_LAYERS = 8192
_MISSING = object()


class _MemoryView(Mapping[int, int]):
    """Read-only memory layers, newest writes first. Missing addresses read 0."""

    __slots__ = ("_writes", "_parent")

    def __init__(self, writes: dict[int, int], parent: Mapping[int, int]):
        self._writes = writes
        self._parent = parent

    def __getitem__(self, address: int) -> int:
        view: Mapping[int, int] | None = self
        while isinstance(view, _MemoryView):
            value = view._writes.get(address, _MISSING)
            if value is not _MISSING:
                return value
            view = view._parent
        if view is not None:
            try:
                return view[address]
            except KeyError:
                pass
        return 0

    def __iter__(self) -> Iterator[int]:
        seen: set[int] = set()
        view: Mapping[int, int] | None = self
        while isinstance(view, _MemoryView):
            for address in view._writes:
                if address not in seen:
                    seen.add(address)
                    yield address
            view = view._parent
        if view is not None:
            for address in view:
                if address not in seen:
                    seen.add(address)
                    yield address

    def __len__(self) -> int:
        return sum(1 for _ in self)


@dataclass(frozen=True)
class Snapshot:
    regs: tuple[int, ...]
    pc: int
    hi: int
    lo: int
    memory: Mapping[int, int] = field(default_factory=dict)
    changed_regs: tuple[int, ...] = ()
    output: str = ""
    halted: bool = False


@dataclass(frozen=True)
class StepResult:
    address: int
    word: int
    fields: dict[str, int]
    mnemonic: str
    snapshot: Snapshot


class Interpreter:
    def __init__(self, program, state, inputs=None):
        self.program = program
        self.state = state
        self.halted = False
        self.output = ""
        self.call_stack = []
        self.inputs = list(inputs) if inputs is not None else []
        self._by_address = {i.address: i for i in program.instructions}
        for addr, byte in program.data.items():
            # Unwritten bytes already read as 0, so skip them to keep memory sparse.
            if byte and u32(addr) not in state.memory.data:
                state.memory.write_byte(addr, byte)
        # Start from the state's current contents, including bytes written before this.
        self._memory_depth = 0
        self._memory: Mapping[int, int] = _MemoryView({}, MappingProxyType(dict(state.memory.data)))
        state.memory.take_writes()

    def _snapshot(self, changed: tuple[int, ...], regs: tuple[int, ...]) -> Snapshot:
        s = self.state
        writes = s.memory.take_writes()
        if writes:
            if self._memory_depth >= _MEMORY_LAYERS:
                # Fold the layers into one copy. Snapshots keep their old layers.
                self._memory = _MemoryView({}, MappingProxyType(dict(s.memory.data)))
                self._memory_depth = 0
            else:
                self._memory = _MemoryView(writes, self._memory)
                self._memory_depth += 1
        return Snapshot(
            regs=(0,) + regs[1:],
            pc=s.pc,
            hi=s.hi,
            lo=s.lo,
            memory=self._memory,
            changed_regs=changed,
            output=self.output,
            halted=self.halted,
        )

    def step(self) -> StepResult:
        if self.halted:
            raise ExecutionError(self.state.pc, None, "Program has halted")

        address = self.state.pc
        instruction = self._by_address.get(address)

        if instruction is None:
            raise ExecutionError(address, None, "No instruction")

        word = instruction.word

        if word is None:
            raise ExecutionError(address, None, "Instruction has no machine word")

        try:
            decoded = decode(word)
        except ValueError as exc:
            raise ExecutionError(address, word, str(exc)) from exc

        is_syscall = decoded.mnemonic == "syscall"
        handler = _HANDLERS.get(decoded.mnemonic)

        if handler is None and decoded.mnemonic not in CONTROL_MNEMONICS and not is_syscall:
            raise ExecutionError(address, word, f"Cannot run '{decoded.mnemonic}'")

        before = tuple(self.state._regs)

        try:
            if is_syscall:
                execute_syscall(self)

                if not self.halted:
                    self.state.pc = u32(address + 4)

            elif decoded.mnemonic in CONTROL_MNEMONICS:
                self.state.pc = execute_control(
                    decoded.mnemonic,
                    decoded.fields,
                    self.state,
                    self.program,
                    self.call_stack,
                )

            else:
                handler(self.state, decoded.fields)
                self.state.pc = u32(address + 4)

        except OverflowError as exc:
            raise ArithmeticOverflowError(address, word) from exc
        except (ValueError, AlignmentError) as exc:
            raise ExecutionError(address, word, str(exc)) from exc

        after = tuple(self.state._regs)
        changed = tuple(n for n in range(32) if before[n] != after[n])

        return StepResult(
            address=address,
            word=word,
            fields=decoded.fields,
            mnemonic=decoded.mnemonic,
            snapshot=self._snapshot(changed, after),
        )


def _signed(x: int) -> int:
    """Read a 32-bit value as signed."""
    x = u32(x)
    return x - (1 << 32) if x & 0x80000000 else x


def _check_overflow(val: int) -> int:
    """Verify result fits in signed 32-bit range, else raise OverflowError."""
    if val < _INT32_MIN or val > _INT32_MAX:
        raise OverflowError("Arithmetic overflow")
    return val


# ---- R-type arithmetic and logic: rd = f(rs, rt) ----
def _r_op(fn):
    def handler(state, f):
        a = state.read_reg(f["rs"])
        b = state.read_reg(f["rt"])
        state.write_reg(f["rd"], fn(a, b))

    return handler


# ---- I-type arithmetic and logic: rt = f(rs, imm) ----
def _i_op(fn):
    def handler(state, f):
        a = state.read_reg(f["rs"])
        state.write_reg(f["rt"], fn(a, f["imm"]))

    return handler


def _mult(state: State, f: dict[str, int]) -> None:
    prod = _signed(state.read_reg(f["rs"])) * _signed(state.read_reg(f["rt"]))
    state.lo = u32(prod)
    state.hi = u32(prod >> 32)


def _mul(state: State, f: dict[str, int]) -> None:
    _mult(state, f)
    state.write_reg(f["rd"], state.lo)


def _break(state: State, f: dict[str, int]) -> None:
    raise ValueError("Break instruction")


def _div(state: State, f: dict[str, int]) -> None:
    a = _signed(state.read_reg(f["rs"]))
    b = _signed(state.read_reg(f["rt"]))
    if b == 0:
        raise ValueError("Division by zero")
    q = abs(a) // abs(b)
    quotient = -q if (a < 0) ^ (b < 0) else q
    remainder = a - quotient * b
    state.lo = u32(quotient)
    state.hi = u32(remainder)


def _sext8(val: int) -> int:
    return val - 0x100 if val & 0x80 else val


def _sext16(val: int) -> int:
    return val - 0x10000 if val & 0x8000 else val


def _eff_addr(state: State, f: dict[str, int]) -> int:
    return u32(_signed(state.read_reg(f["rs"])) + f["imm"])


def _load(fn):
    def handler(state: State, f: dict[str, int]) -> None:
        addr = _eff_addr(state, f)
        state.write_reg(f["rt"], fn(state.memory, addr))

    return handler


def _store(fn):
    def handler(state: State, f: dict[str, int]) -> None:
        addr = _eff_addr(state, f)
        fn(state.memory, addr, state.read_reg(f["rt"]))

    return handler


_HANDLERS: dict = {
    # R-type
    "add": _r_op(lambda a, b: _check_overflow(_signed(a) + _signed(b))),
    "addu": _r_op(lambda a, b: a + b),
    "sub": _r_op(lambda a, b: _check_overflow(_signed(a) - _signed(b))),
    "subu": _r_op(lambda a, b: a - b),
    "and": _r_op(lambda a, b: a & b),
    "or": _r_op(lambda a, b: a | b),
    "xor": _r_op(lambda a, b: a ^ b),
    "nor": _r_op(lambda a, b: ~(a | b)),
    "slt": _r_op(lambda a, b: int(_signed(a) < _signed(b))),
    "sltu": _r_op(lambda a, b: int(a < b)),
    # I-type
    "addi": _i_op(lambda a, imm: _check_overflow(_signed(a) + imm)),
    "addiu": _i_op(lambda a, imm: a + imm),
    "slti": _i_op(lambda a, imm: int(_signed(a) < imm)),
    "sltiu": _i_op(lambda a, imm: int(a < u32(imm))),
    "andi": _i_op(lambda a, imm: a & imm),
    "ori": _i_op(lambda a, imm: a | imm),
    "xori": _i_op(lambda a, imm: a ^ imm),
    # Shifts
    "sll": lambda s, f: s.write_reg(f["rd"], s.read_reg(f["rt"]) << f["shamt"]),
    "srl": lambda s, f: s.write_reg(f["rd"], s.read_reg(f["rt"]) >> f["shamt"]),
    "sra": lambda s, f: s.write_reg(f["rd"], _signed(s.read_reg(f["rt"])) >> f["shamt"]),
    "sllv": lambda s, f: s.write_reg(f["rd"], s.read_reg(f["rt"]) << (s.read_reg(f["rs"]) & 31)),
    # Upper immediate
    "lui": _i_op(lambda a, imm: (imm & 0xFFFF) << 16),
    # Multiply / Divide & HI / LO
    "mult": _mult,
    "mul": _mul,
    "div": _div,
    "break": _break,
    "mfhi": lambda s, f: s.write_reg(f["rd"], s.hi),
    "mflo": lambda s, f: s.write_reg(f["rd"], s.lo),
    # Loads
    "lb": _load(lambda m, a: _sext8(m.read_byte(a))),
    "lbu": _load(lambda m, a: m.read_byte(a)),
    "lh": _load(lambda m, a: _sext16(m.read_half(a))),
    "lhu": _load(lambda m, a: m.read_half(a)),
    "lw": _load(lambda m, a: m.read_word(a)),
    # Stores
    "sb": _store(lambda m, a, v: m.write_byte(a, v)),
    "sh": _store(lambda m, a, v: m.write_half(a, v)),
    "sw": _store(lambda m, a, v: m.write_word(a, v)),
}
