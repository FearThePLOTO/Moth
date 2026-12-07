<img width="150" height="150" align="left" style="float: left; margin: 0 10px 0 0;" alt="Moth icon" src="docs/assets/moth-icon.png">

# Moth

Moth is a MIPS assembler and step debugger. It turns MIPS source into machine words and keeps the source line, address, and bit fields in one place.

The assembler is complete for the lab instruction set. The interpreter and step debugger run from the command line or in the desktop IDE.

<br clear="left">

![Moth banner](docs/assets/moth-banner.gif)

# How to install

**Manual setup — there is no automatic installer.**  
You need **Python 3.11+**, **Node.js**, and **pnpm**.

### 1. Clone the repo

```sh
git clone https://github.com/FearThePLOTO/Moth.git
cd Moth
```

### 2. Python backend (Moth engine + desktop shell)

```sh
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
python -m pip install -e ".[dev]"
python -m pip install -e ".[ui]" # optional: desktop IDE (pywebview)
```

### 3. Web UI (React + Monaco)

```sh
cd web
pnpm install
pnpm run build
cd ..
```

### 4. Run the desktop IDE

```sh
python -m moth.desktop
```

Or, after installing the `ui` extra:

```sh
moth-desktop
```

# Usage

Assemble a file and see the machine word behind each instruction:

```sh
moth asm program.asm
```

Run it. `--input` preloads values for read syscalls, in order:

```sh
moth run program.asm --input 5 --input 7
```

Step through it:

```sh
moth debug program.asm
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

Package it as a standalone executable (PyInstaller, onedir build):

```sh
python -m pip install pyinstaller
pnpm --dir web build
python -m PyInstaller moth.spec --noconfirm
```

The output folder is `dist/MothIDE/` — zip it to share and run `MothIDE.exe`.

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
python -m pytest
ruff check .
ruff format --check .
```

CI runs the tests on Ubuntu and Windows, builds and lints the web UI, and runs Ruff.

Package it as a standalone executable (PyInstaller, onedir build):

```sh
python -m pip install pyinstaller
pnpm --dir web run build
python -m PyInstaller moth.spec --noconfirm
```

The output folder is `dist/MothIDE/` — zip it to share and run `MothIDE.exe`.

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
python -m pytest
ruff check .
ruff format --check .
```

CI runs the tests on Ubuntu and Windows, builds and lints the web UI, and runs Ruff.

# Team

<table>
  <tr>
    <td align="center" width="14%">
      <a href="https://github.com/FearThePLOTO"><img src="https://github.com/FearThePLOTO.png?size=160" width="80" height="80" alt="Abdallh Ashraf"></a><br>
      <b>Abdallh Ashraf</b>
    </td>
    <td align="center" width="14%">
      <a href="https://github.com/mohamed-magdy19"><img src="https://github.com/mohamed-magdy19.png?size=160" width="80" height="80" alt="Mohamed Hendawy"></a><br>
      <b>Mohamed Hendawy</b>
    </td>
    <td align="center" width="14%">
      <a href="https://github.com/MohamedAttia2005"><img src="https://github.com/MohamedAttia2005.png?size=160" width="80" height="80" alt="Mohamed Abdulrahman"></a><br>
      <b>Mohamed Abdulrahman</b>
    </td>
    <td align="center" width="14%">
      <a href="https://github.com/raghdaa-gad"><img src="https://github.com/raghdaa-gad.png?size=160" width="80" height="80" alt="Raghda Gad"></a><br>
      <b>Raghda Gad</b>
    </td>
    <td align="center" width="14%">
      <a href="https://github.com/Mo-Bassem"><img src="https://github.com/Mo-Bassem.png?size=160" width="80" height="80" alt="Mohamed Basem"></a><br>
      <b>Mohamed Basem</b>
    </td>
    <td align="center" width="14%">
      <a href="https://github.com/noorkandil"><img src="https://github.com/noorkandil.png?size=160" width="80" height="80" alt="Noor Mousa"></a><br>
      <b>Noor Mousa</b>
    </td>
    <td align="center" width="14%">
      <a href="https://github.com/yousef394"><img src="https://github.com/yousef394.png?size=160" width="80" height="80" alt="Yousef Ahmed"></a><br>
      <b>Yousef Ahmed</b>
    </td>
  </tr>
</table>

# License

MIT. See [LICENSE](LICENSE).