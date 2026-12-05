# Cutest Puppy Draw

[![make.fun · u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8.svg)](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8?utm_source=github&utm_medium=readme&utm_campaign=u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8)
[![rank](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/ajidasidiq/cutest-puppy-draw/rank.svg)](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8)
[![reward](https://make.fun/badge/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8/ajidasidiq/cutest-puppy-draw/reward.svg)](https://make.fun/bounty/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8?utm_source=github&utm_medium=readme&utm_campaign=u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8)

A tiny golden puppy peeking out of a pastel teacup, drawn **entirely with code** —
no photo, no pasted image, no image generation. Built for the make.fun bounty
["Draw the Cutest Puppy"](https://make.fun/c/u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8).

## The picture

A chibi golden puppy with huge glossy eyes, floppy caramel ears, a pink nose and
a tiny tongue peeking out, sitting in a mint teacup with its paws draped over the
rim. Steam curls up from the cup into a little pink heart, a butterfly rests on
the rim, and the warm peach background is dotted with soft bokeh — the whole
scene is built to make you say "aww" at first glance.

## How it works

`main.ts` is a single self-contained program (pure TypeScript, zero
dependencies, Node ≥ 22.18). It ships its own tiny software rasterizer —
ellipses, smooth blobs from Catmull-Rom splines, bezier strokes, radial glows
and gradients — plus a hand-rolled PNG encoder (zlib + CRC32, stdlib only).
Every pixel of the puppy, the cup and the background is computed by code.

## Run it

```sh
node main.ts
```

It writes `/output/entry.png` (1024×1024 PNG, well under 1 MiB) and then
validates its own output loudly: PNG signature, IHDR dimensions, the 1 MiB
size cap, an intact IEND chunk, IDAT data that inflates to exactly the right
number of bytes, colour variety, and a check that the puppy's fur and eyes
are actually present in the picture. Any failure exits non-zero.

## License

MIT — see [LICENSE](LICENSE).
