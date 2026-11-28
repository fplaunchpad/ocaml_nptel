#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
out=${1:?Usage: build.sh OUTPUT_DIRECTORY}
mkdir -p "$out"
out=$(cd "$out" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
version=0.2.0-261127-3b71fa5
npm install --prefix "$work" --no-package-lock --no-audit --no-fund \
    "unkernel@$version" esbuild@0.25.12
sdk="$work/node_modules/unkernel/dist"

docker build --platform linux/arm64 -t ocaml-course-unkernel \
    -f "$here/Dockerfile" "$here/.."
container=$(docker create --platform linux/arm64 ocaml-course-unkernel)
trap 'docker rm "$container" >/dev/null; rm -rf "$work"' EXIT
docker export "$container" > "$work/rootfs.tar"

# Use the pinned release's init helper and terminal server.
cd "$work"
UNKERNEL_CACHE_DIR="$work/cache" node --input-type=module <<'JS'
import { createKernel, fetchDistro } from "unkernel";
import { writeFile } from "node:fs/promises";
const vm = await createKernel({ distro: await fetchDistro("alpine") });
try {
    for (const [guest, local] of [["/usr/bin/kwbox", "kwbox"], ["/usr/lib/kw/rc", "rc"]]) {
        const result = await vm.exec("cat", [guest], { user: "root", encoding: "buffer" });
        if (result.exitCode !== 0) throw new Error("Could not read " + guest);
        await writeFile(local, result.stdout);
    }
} finally {
    vm.stop();
}
JS
cat > "$work/inittab" <<'INIT'
::sysinit:/usr/lib/kw/rc
hvc0::respawn:/usr/bin/kwbox tty login
::respawn:/usr/bin/kwbox tty serve
INIT

docker run --rm --platform linux/arm64 \
    -v "$work:/work:ro" -v "$out:/out" debian:trixie-slim sh -ec '
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y -qq erofs-utils >/dev/null
    mkdir /rootfs
    tar -xf /work/rootfs.tar -C /rootfs
    mkdir -p /rootfs/dev /rootfs/proc /rootfs/sys /rootfs/run /rootfs/tmp
    install -Dm755 /work/kwbox /rootfs/usr/bin/kwbox
    install -Dm755 /work/rc /rootfs/usr/lib/kw/rc
    install -m644 /work/inittab /rootfs/etc/inittab
    echo ocaml-vm >/rootfs/etc/hostname
    echo ocaml-course >/rootfs/usr/lib/kw-distro
    mkfs.erofs --quiet -L kwroot -zzstd,level=6 /out/ocaml.erofs.tmp /rootfs
    mv /out/ocaml.erofs.tmp /out/ocaml.erofs
'
printf 'export { createKernel, checkSupport } from "unkernel/web";\n' > "$work/browser.mjs"
"$work/node_modules/.bin/esbuild" "$work/browser.mjs" --bundle --format=iife \
    --global-name=NptelUnkernel --target=es2022 \
    --define:import.meta.url=nptelUnkernelScriptURL \
    --banner:js='const nptelUnkernelScriptURL = document.currentScript.src;' \
    --outfile="$out/unkernel.js"
cp "$sdk/unkernel.wasm" "$out/"
cp "$sdk/../LICENSE" "$sdk/../LICENSE-MIT" "$sdk/../THIRD-PARTY.md" "$out/"
