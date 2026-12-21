#!/usr/bin/env bash
# Build the Linux release bundle inside a baseline distro (Ubuntu 22.04).
#
# PyInstaller bundles shared libraries from the build machine, so building on
# Arch would make the release require a newer glibc than Ubuntu 22.04 has.
# Run on the host (podman or docker required):
#
#   packaging/linux/build-container.sh [image]
#
# Outputs dist/Moth-v<version>-linux-x86_64.tar.gz and .run in the repo.
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
image=${1:-docker.io/library/ubuntu:22.04}
container=$(command -v podman || command -v docker) || {
  echo "build-container: podman or docker is required." >&2
  exit 1
}
work=${MOTH_BUILD_DIR:-${TMPDIR:-/tmp}/moth-linux-build}
rm -rf "$work"
mkdir -p "$work"

echo "Copying the repo to $work ..."
tar -C "$repo" \
  --exclude=./.git --exclude=./.venv --exclude=./build --exclude=./dist \
  --exclude=./node_modules --exclude=./web/node_modules --exclude='__pycache__' \
  --exclude=./.ruff_cache --exclude=./.pytest_cache --exclude=./.uv-cache \
  -cf - . | tar -C "$work" -xf -

if [ ! -f "$work/web/dist/index.html" ]; then
  echo "build-container: web/dist is missing on the host; run 'mise run build' first." >&2
  exit 1
fi

"$container" run --rm -v "$work":/work:Z -w /work "$image" bash -euxo pipefail -c '
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends \
    ca-certificates curl git build-essential binutils file \
    libegl1 libgl1 libxkbcommon0 libxkbcommon-x11-0 libnss3 libgbm1 libasound2 \
    libxcb-cursor0 libxcb-icccm4 libxcb-image0 libxcb-keysyms1 libxcb-randr0 \
    libxcb-render-util0 libxcb-shape0 libxcb-sync1 libxcb-xfixes0 libxcb-xinerama0 \
    libxcb-xkb1 libdbus-1-3 libfontconfig1 fonts-dejavu-core \
    libglib2.0-0 libxrandr2 libxcomposite1 libxdamage1 libxtst6 libxkbfile1
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
  uv sync --python 3.12 --all-extras --frozen
  uv run --with pyinstaller python -m PyInstaller moth.spec --noconfirm --clean
  uv run python packaging/trim_bundle.py dist/MothIDE
  PYWEBVIEW_GUI=qt QT_QPA_PLATFORM=offscreen \
    QTWEBENGINE_CHROMIUM_FLAGS="--no-sandbox --disable-gpu" \
    ./dist/MothIDE/MothIDE --smoke-test
  packaging/linux/build.sh
'

echo "Copying artifacts to $repo/dist ..."
mkdir -p "$repo/dist"
cp "$work"/dist/Moth-v*-linux-x86_64.* "$repo/dist/"

echo "Done:"
ls -lh "$repo"/dist/Moth-v*-linux-x86_64.* "$work"/dist/Moth-v*-linux-x86_64.* 2>/dev/null || true
