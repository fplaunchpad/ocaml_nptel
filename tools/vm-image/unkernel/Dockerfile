FROM alpine:3.23 AS course

RUN apk add --no-cache ocaml5 ocaml5-compiler-libs dune musl-dev nano less \
    opam curl git make patch pkgconf linux-headers
ENV OPAMYES=1 OPAMROOTISOK=1 OPAMJOBS=4
RUN test "$(ocamlc -version)" = 5.4.0 && test "$(dune --version)" = 3.20.2 \
    && opam init --bare --disable-sandboxing \
    && opam switch create ocaml-system ocaml-system.5.4.0 \
    && opam pin add dune 3.20.2
ENV OCAMLPATH=/root/.opam/ocaml-system/lib
RUN opam pin add bisect_ppx \
    git+https://github.com/patricoferris/bisect_ppx.git#7061d643ff492b0045796357ee6917ded21fb1f0 \
    && opam install ounit2 qcheck ocamlfind mirage.4.11.0

RUN printf '%s\n' 'export PATH=/usr/bin:/root/.opam/ocaml-system/bin:$PATH' \
    'export OCAMLPATH=/root/.opam/ocaml-system/lib' > /etc/profile.d/ocaml-course.sh
COPY image/projects/ /root/
COPY image-v6/projects/m12/ /root/m12/
RUN . /etc/profile.d/ocaml-course.sh \
    && (cd /root/bowling && dune runtest --instrument-with bisect_ppx) \
    && (cd /root/streak && dune runtest --instrument-with bisect_ppx) \
    && cd /root/m12/hello && mirage configure -t unix && make depend && make build \
    && mirage configure -t hvt && grep -q Solo5_os.Main.run mirage/main.ml \
    && mirage configure -t unix && make build

RUN opam clean -a \
    && rm -rf /root/.opam/repo /root/.opam/download-cache /root/.cache \
        /root/.opam/*/.opam-switch/sources /root/.opam/*/.opam-switch/build \
    && find /root/.opam /usr/lib/ocaml \( -name '*.cmt' -o -name '*.cmti' \) -delete
