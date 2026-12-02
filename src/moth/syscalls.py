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


def _read_integer(interpreter) -> None:  # Read the next integer input and store it in $v0
    if not interpreter.inputs:
        raise ValueError("No more integer inputs available")

    value = interpreter.inputs.pop(0)
    interpreter.state.write_reg(2, value)


def _exit(interpreter) -> None:  # Halt execution without changing the program counter
    interpreter.halted = True


SYSCALLS = {
    1: _print_integer,
    4: _print_string,
    5: _read_integer,
    10: _exit,
}


def execute_syscall(interpreter) -> None:  # Dispatch a syscall based on the service number in $v0
    service_number = interpreter.state.read_reg(2)

    handler = SYSCALLS.get(service_number)

    if handler is None:
        raise ValueError(f"Unsupported syscall service: {service_number}")

    handler(interpreter)
