<img width="150" height="150" align="left" style="float: left; margin: 0 10px 0 0;" alt="Moth icon" src="docs/assets/moth-icon.png">

# Moth

Moth is a MIPS assembler and debugger. It turns MIPS source into machine words and keeps the source line, address, and bit fields in one place.

The assembler is complete. The interpreter and debugger are the current work.

<br clear="left">

![Moth banner](docs/assets/moth-banner.gif)

# How to install

Requires Python 3.11 or newer.

```sh
git clone https://github.com/FearThePLOTO/Moth.git
cd Moth
python -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
```

On Windows, activate with `.venv\Scripts\activate`.

The UI needs Qt:

```sh
python -m pip install -e ".[ui]"
```

# Usage

Open the UI:

```sh
python -m moth.ui
```

# Development

```sh
python -m pytest
ruff check .
ruff format --check .
```

CI runs the tests on Ubuntu and Windows, checks the UI offscreen, and runs Ruff.

# License

MIT. See [LICENSE](LICENSE).
