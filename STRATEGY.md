# Strategy — Draw the Cutest Puppy

Judge: z-ai/glm-5.3-flash, pairwise, criteria in priority order:
1. a cute puppy drawn entirely with code
2. cuteness at first glance / immediate aww factor
3. craft: composition, colour and detail
4. originality — a fresh distinctive take, not a generic puppy picture
5. fit to the theme

## How this entry answers each criterion

1. **Drawn entirely with code.** `main.ts` is a zero-dependency program with
   its own software rasterizer and PNG encoder. No photo, no downloaded or
   pasted image, no AI image generation anywhere in the pipeline.
2. **Aww at first glance.** Chibi proportions do the work: an oversized head,
   two enormous glossy eyes with big white catchlights, a small pink nose,
   blush cheeks, a tiny tongue peeking out, and worried-cute raised brows.
   The puppy fills the centre of the frame — nothing to hunt for.
3. **Craft.** A warm peach gradient background with soft bokeh and sparkles,
   a mint teacup with shading, a saucer and ground shadow, paws with toe
   lines and contact shadows, a butterfly on the rim, steam curls and
   floating hearts. Composition is centred and symmetric, colours are a
   warm/cool contrast (golden fur against mint cup).
4. **Originality.** Not a generic puppy portrait: the puppy is *in a teacup*,
   small enough to sit in it, paws over the rim, with the steam itself
   curling into a heart above its head. A teacup puppy is a distinct scene,
   not a stock pose.
5. **Fit.** One puppy, clearly the subject, clearly cute, clearly the theme.

## Engineering notes

- Pure TypeScript, no dependencies, so the grader's sandbox needs nothing
  installed and no network.
- The program validates its own output and fails loudly (signature, IHDR,
  size cap, IEND, IDAT inflate check, colour variety, fur/eye presence),
  so a broken render can never silently pass as an entry.
