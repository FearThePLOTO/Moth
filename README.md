<img width="150" height="150" align="left" style="float: left; margin: 0 10px 0 0;" alt="Moth icon" src="docs/assets/moth-icon.png">

# Moth

Moth is a MIPS assembler and step debugger. It turns MIPS source into machine words and keeps the source line, address, and bit fields in one place.

The assembler is complete for the lab instruction set. The interpreter and step debugger run from the command line or in the desktop IDE.

<br clear="left">

![Moth banner](docs/assets/moth-banner.gif)

# How to install

**There is no installer yet. Moth runs from source.** You need git and
[mise](https://mise.jdx.dev). mise installs Python, Node, pnpm, and every
dependency for you.

Install mise once:

```sh
curl -fsSL https://mise.run | sh        # Linux and macOS
```

```powershell
irm https://mise.run/powershell | iex   # Windows
```

Then:

```sh
git clone https://github.com/FearThePLOTO/Moth.git
cd Moth
mise trust
mise run setup
mise run run
```

On Debian and Ubuntu the desktop window also needs the Qt system libraries:

```sh
mise run setup:system
```

On other distros install the Qt WebEngine runtime with your package manager.

See [CONTRIBUTORS.md](CONTRIBUTORS.md) for the rest of the commands.

# Usage

Assemble a file and see the machine word behind each instruction:

```sh
uv run moth asm program.asm
```

Run it. `--input` preloads values for read syscalls, in order:

```sh
uv run moth run program.asm --input 5 --input 7
```

Step through it:

```sh
uv run moth debug program.asm
```

Inside the debugger:

| Command | What it does |
| --- | --- |
| `s [n]` | Step n instructions, one by default |
| `n` | Step over the current `jal` |
| `r` | Run to a breakpoint, the end, or an error |
| `b TARGET` | Break at a line, label, or `0x` address |
| `d TARGET` | Delete a breakpoint |
| `p REG` | Print a register |
| `m ADDR [N]` | Print N memory words |
| `q` | Quit |
| `h` | Help |

Program input for read syscalls (`$v0` = 5, 8, 12) is entered in the
PROGRAM INPUT box in the Run & Debug panel and applied on the next
Assemble / Run.

The assembler also works as a library:

<details>
<summary>Assembler API</summary>

```python
from moth.asm import assemble

program = assemble("""
        .text
        li   $t0, 5
        sw   $t0, 0($s0)
""")

for ins in program.instructions:
    print(hex(ins.address), ins.text, f"{ins.word:#010x}")
```

`program.symbols` holds the label addresses. `program.errors` holds what went wrong.

</details>

# Development

```sh
mise run check   # lint, test, build the UI, and smoke the desktop app
```

CI runs the same tasks on Ubuntu and Windows, builds a Windows executable, and
launches it before uploading the zip. See [CONTRIBUTORS.md](CONTRIBUTORS.md) for
every task.

Build a standalone app folder for the current OS:

```sh
mise run package
```

The output is `dist/MothIDE/`. On Windows, zip it and run `MothIDE.exe`.

On Linux, Wayland launchers and bars find the app icon through a desktop
entry, not the window icon. After packaging, install it once:

```sh
mise run install-desktop
```

# License

MIT. See [LICENSE](LICENSE).
