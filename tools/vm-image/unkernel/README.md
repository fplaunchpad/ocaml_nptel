# ARM64 course VM evaluation

Build the candidate from the book root with Docker, Node 24 or later,
and npm. The builder uses ARM64 Alpine 3.23, OCaml 5.4.0, Dune 3.20.2,
and the pinned unkernel release. Opam dependencies and the MirageOS
monorepo are resolved when the image is built.

```sh
bash tools/vm-image/unkernel/build.sh _vm-prototype/unkernel-dist
SITE_DIR="$PWD/_vm-prototype/unkernel-site" ASSET_ROOT='' COPY_ASSETS=1 \
  bash tools/build-site.sh
```

The online terminal selects unkernel in Chromium-based browsers with
JSPI and v86 elsewhere. Use the **VM engine** menu to select a different
engine before starting, or restart an open terminal with the selected
engine. Restarting discards the active session's changes. The offline
packager defaults to v86.

Stage the image for the VM data repository and serve the staged output
locally to exercise the same disk layout used on GitHub Pages.

```sh
python3 tools/vm-image/unkernel/stage-pages.py \
  _vm-prototype/unkernel-dist _vm-prototype/unkernel-pages
node tools/vm-image/unkernel/serve.mjs _vm-prototype/unkernel-site \
  _vm-prototype/unkernel-pages _vm-prototype/images-v6
```

Publish the staged output under `current/unkernel/` in
`fplaunchpad/ocaml-browser-vm`. The manifest identifies a directory of
512 KiB chunks by the image's SHA-256. Keeping the old directory
available during deployment lets sessions that opened the previous
manifest keep fetching their image. The course uses an in-memory
overlay and boots without a guest network backend.

On the local server, append `?unkernel=/candidate` to a lecture URL
with a VM terminal. Append `?vmbase=/baseline` to use the local v86
reference image. Run `check-selection.mjs` with the lecture URL and no
query parameters to verify browser defaults and restarting with v86.

Run the same browser workflow on both engines. Each run opens a fresh
browser and reports command wall times and cumulative VM resource
transfer sizes. This measures local HTTP transfers, including response
overhead. To compare across machines, record the browser version and
run the two commands sequentially.

```sh
node tools/vm-image/unkernel/evaluate.mjs \
  'http://127.0.0.1:8769/M09-L03-test-design.html?vmbase=/baseline'
node tools/vm-image/unkernel/evaluate.mjs \
  'http://127.0.0.1:8769/M09-L03-test-design.html?unkernel=/candidate'
```

To evaluate the double-click offline experience, package the ARM64
image, extract the archive, and run the same workflow against the
lecture's `file://` URL. The browser context disables networking for
local-file tests. The packager presents the split image to unkernel as
a read-only block device.

```sh
python3 tools/build-offline.py --unkernel --vm-dir _vm-prototype/unkernel-dist \
  --output _vm-prototype/unkernel-offline.tar.gz
mkdir -p _vm-prototype/unkernel-offline-check
tar -xf _vm-prototype/unkernel-offline.tar.gz -C _vm-prototype/unkernel-offline-check
node tools/vm-image/unkernel/evaluate.mjs \
  "file://$PWD/_vm-prototype/unkernel-offline-check/ocaml-nptel-offline/M09-L03-test-design.html"
```

## Evaluation on 28 November 2026

One cold-browser run per engine on the same ARM64 Mac in Chromium
148.0.7778.96. Both guests had 512 MiB of memory. The comparison includes
the toolchain and filesystem differences between the shipped x86 image
and the ARM64 candidate. The timing does not isolate the emulator.

| Workflow | v86 | Unkernel |
| --- | ---: | ---: |
| Start to shell | 1.37 s | 0.67 s |
| Start through first Hello build and run | 17.65 s | 1.79 s |
| Morse build and tests | 44.71 s | 4.87 s |
| Morse rebuild after edit | 14.56 s | 1.41 s |
| Bowling coverage from scratch | 129.39 s | 8.63 s |
| Mirage edit, rebuild and run | 41.80 s | 10.83 s |
| Mirage hvt and unix reconfigure | 32.89 s | 4.46 s |

Cumulative local HTTP VM transfers through the first Hello build
were 62.4 MiB for v86 and 57.2 MiB for unkernel. The aggregate
includes the engine and response overhead. A remote deployment can
have a different latency and cache profile.

The candidate passed the browser coverage viewer, C toolchain,
MirageOS workflow, and reset-on-reload checks. The extracted book
passed the same VM workflow in Chromium with remote requests blocked.
The offline smoke test also checked search, slides, and OCaml and OxCaml
cells. Firefox 150.0.2 lacks the JSPI support required by this build.
The tested WebKit 26.4 renderer booted the Zstandard image from the
archive but crashed during the first Hello build. The earlier LZ4
archive reached the clean coverage build, which timed out on WebKit.

The Zstandard-compressed EROFS image is 325 MiB and the extracted
book is distributed as a 369 MiB archive. The earlier LZ4 build needed
a 4 KiB decompressed extent limit to boot and produced an 846 MiB disk.
The Pages package splits the disk into 650 chunks and does not need
HTTP range requests.
