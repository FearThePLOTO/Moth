# MIPS syscall services


def _to_signed_32(value: int) -> int:  # Interpret a 32-bit unsigned value as a signed integer
    value &= 0xFFFFFFFF
    if value & 0x80000000:
        return value - 0x100000000

    return value


def _print_integer(interpreter) -> None:  # Print the signed integer stored in $a0
    value = interpreter.state.read_reg(4)
    signed_value = _to_signed_32(value)
    interpreter.output += str(signed_value) + "\n"


def _print_string(interpreter) -> None:
    """Print a null-terminated string starting at the address in $a0."""
    address = interpreter.state.read_reg(4)
    memory = interpreter.state.memory

    characters = []

    while True:
        byte = memory.read_byte(address)

        if byte == 0:
            break

        characters.append(bytes([byte]).decode("latin-1"))
        address += 1

    interpreter.output += "".join(characters) + "\n"


def _print_char(interpreter) -> None:  # Print the low byte stored in $a0
    value = interpreter.state.read_reg(4)
    interpreter.output += bytes([value & 0xFF]).decode("latin-1")


def _next_input(interpreter):  # Return the next preloaded integer or string
    if not interpreter.inputs:
        raise ValueError("No more input available")

    return interpreter.inputs.pop(0)


def _read_integer(interpreter) -> None:  # Read the next integer input and store it in $v0
    value = _next_input(interpreter)
    interpreter.state.write_reg(2, int(value) if isinstance(value, str) else value)


def _read_char(interpreter) -> None:  # Read the next character input and store it in $v0
    while True:
        value = _next_input(interpreter)
        if not isinstance(value, str) or value:
            break

    if isinstance(value, str):
        if len(value) > 1:
            interpreter.inputs.insert(0, value[1:])
        value = ord(value[0])

    interpreter.state.write_reg(2, value & 0xFF)


def _read_string(interpreter) -> None:
    """Read a line into the buffer at $a0, up to $a1 bytes including the null."""
    address = interpreter.state.read_reg(4)
    max_length = interpreter.state.read_reg(5)

    if max_length == 0:
        return

    value = _next_input(interpreter)
    text = value if isinstance(value, str) else str(value)
    line, newline, tail = text.encode("latin-1").partition(b"\n")
    limit = max_length - 1

    data = line[:limit]
    if newline and len(line) < limit:
        data += b"\n"

    for offset, byte in enumerate(data):
        interpreter.state.memory.write_byte(address + offset, byte)
    interpreter.state.memory.write_byte(address + len(data), 0)

    if tail:
        interpreter.inputs.insert(0, tail.decode("latin-1"))


def _exit(interpreter) -> None:  # Halt execution without changing the program counter
    interpreter.halted = True


SYSCALLS = {
    1: _print_integer,
    4: _print_string,
    5: _read_integer,
    8: _read_string,
    10: _exit,
    11: _print_char,
    12: _read_char,
    17: _exit,
}


def execute_syscall(interpreter) -> None:  # Dispatch a syscall based on the service number in $v0
    service_number = interpreter.state.read_reg(2)

    handler = SYSCALLS.get(service_number)

    if handler is None:
        raise ValueError(f"Unsupported syscall service: {service_number}")

    handler(interpreter)
