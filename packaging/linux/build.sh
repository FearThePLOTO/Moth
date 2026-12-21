#!/usr/bin/env bash
# Package dist/MothIDE into the Linux release tarball and self-extracting .run.
# Run after `mise run package` (which trims the bundle on Linux).
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repo"

version=$(sed -n 's/^version = "\(.*\)"$/\1/p' pyproject.toml | head -n1)
[ -n "$version" ] || { echo "build-linux: could not read version from pyproject.toml" >&2; exit 1; }

src="dist/MothIDE"
[ -x "$src/MothIDE" ] || { echo "build-linux: missing dist/MothIDE/MothIDE; run 'mise run package' first." >&2; exit 1; }

name="Moth-v${version}-linux-x86_64"
stage=$(mktemp -d)
header_tmp=$(mktemp)
header=$(mktemp)
trap 'rm -rf "$stage" "$header_tmp" "$header"' EXIT

mkdir -p "$stage/MothIDE" dist
cp -a "$src/." "$stage/MothIDE/"
rm -f "$stage/MothIDE/MANIFEST.sha256"
(
  cd "$stage/MothIDE"
  find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum
) > "$stage/MANIFEST.sha256"
mv "$stage/MANIFEST.sha256" "$stage/MothIDE/MANIFEST.sha256"

tar_out="dist/${name}.tar.gz"
tar --sort=name --mtime='@0' --owner=0 --group=0 --numeric-owner -cf - -C "$stage" MothIDE | gzip -9 -n > "$tar_out"
payload_sha=$(sha256sum "$tar_out" | awk '{print $1}')

sed -e "s|@VERSION@|${version}|g" \
  -e "s|@PAYLOAD_SHA256@|${payload_sha}|g" \
  -e "s|@PAYLOAD_LINE@|__PAYLOAD_LINE__|g" \
  packaging/linux/moth-installer.sh.in > "$header_tmp"
payload_line=$(( $(wc -l < "$header_tmp") + 1 ))
sed "s|__PAYLOAD_LINE__|${payload_line}|g" "$header_tmp" > "$header"
sh -n "$header" || { echo "build-linux: installer header has a shell syntax error" >&2; exit 1; }

run_out="dist/${name}.run"
cat "$header" "$tar_out" > "$run_out"
chmod 755 "$run_out"

actual_sha=$(tail -n +"$payload_line" "$run_out" | sha256sum | awk '{print $1}')
[ "$actual_sha" = "$payload_sha" ] || { echo "build-linux: embedded payload self-check failed" >&2; exit 1; }

printf 'Built %s (%s)\n' "$tar_out" "$payload_sha"
printf 'Built %s (payload sha256 %s)\n' "$run_out" "$payload_sha"
