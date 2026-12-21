<img width="150" height="150" align="left" style="float: left; margin: 0 10px 0 0;" alt="Moth icon" src="docs/assets/moth-icon.png">

# Moth

Moth is a MIPS assembler and step debugger. It turns MIPS source into machine words and keeps the source line, address, and bit fields in one place.

The assembler is complete for the lab instruction set. The interpreter and step debugger run from the command line or in the desktop IDE.

<br clear="left">

![Moth banner](docs/assets/moth-banner.gif)

# How to install

Download the latest release from
[GitHub Releases](https://github.com/FearThePLOTO/Moth/releases).

| File | Platform |
| --- | --- |
| `Moth-v0.1.0-windows-setup.exe` | Windows 10/11 (x64), the setup wizard |
| `Moth-v0.1.0-windows.zip` | Windows 10/11 (x64), portable folder |
| `Moth-v0.1.0-linux-x86_64.run` | Linux (x86_64), self-extracting installer |
| `Moth-v0.1.0-linux-x86_64.tar.gz` | Linux (x86_64), portable folder |

**Windows.** Run the setup wizard, then open Moth IDE from the Start Menu or
the desktop shortcut. The wizard installs per user (no admin prompt), offers a
desktop shortcut, and installs the Microsoft Edge WebView2 Runtime if Windows
does not already have it. The Windows builds are not code-signed, so
SmartScreen may show "Windows protected your PC": click **More info** then
**Run anyway**. The portable zip needs the WebView2 runtime too, which Windows
10 and 11 usually already have.

**Linux.** The `.run` installer is a single file and works on any common
x86_64 distro with glibc 2.35 or newer (Ubuntu 22.04+, Debian 12+, Fedora,
Arch):

```sh
chmod +x Moth-v0.1.0-linux-x86_64.run
./Moth-v0.1.0-linux-x86_64.run
```

It installs for your user only, into `~/.local/opt/moth-ide`, and adds a
`moth-ide` launcher, a desktop entry, an icon, and an uninstaller. If shared
libraries are missing it detects your package manager (apt, pacman, dnf,
zypper), shows the packages, and asks before installing them with sudo. Use
`--yes` for a non-interactive install. The `tar.gz` is the same bundle if you
prefer to unpack it yourself:

```sh
tar -xzf Moth-v0.1.0-linux-x86_64.tar.gz
./MothIDE/MothIDE
```

Your settings live in `~/.local/share/Moth` (`%LOCALAPPDATA%\Moth` on Windows)
and are kept when you upgrade or uninstall.

**Verify a download.** Every release includes `SHA256SUMS.txt`:

```sh
sha256sum -c SHA256SUMS.txt        # Linux
```

```powershell
Get-FileHash .\Moth-v0.1.0-windows-setup.exe -Algorithm SHA256  # Windows
```

**Uninstall.** Windows: Settings > Apps > Moth IDE. Linux:
`~/.local/bin/moth-ide-uninstall`.

**Limits.** No macOS, ARM, or 32-bit builds. Linux needs glibc (not Alpine or
NixOS).

# Run from source

For development you need git and [mise](https://mise.jdx.dev). mise installs
Python, Node, pnpm, and every dependency for you.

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

Build the release installers:

```sh
mise run package:linux    # Ubuntu 22.04 baseline via podman -> dist/*.run, *.tar.gz
mise run package:windows  # Windows only -> dist/*-windows-setup.exe, *-windows.zip
```

On Linux, Wayland launchers and bars find the app icon through a desktop
entry, not the window icon. After packaging, install it once:

```sh
mise run install-desktop
```

# License

MIT. See [LICENSE](LICENSE).
