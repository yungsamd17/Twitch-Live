# Font Awesome subset (local icons, no CDN)

Icons ship inside the extension. There is no CDN link and there must
never be one: a CDN means network traffic, a delay/flash on popup
open, and broken icons offline.

This is not the full Font Awesome. It is a subset with only the
glyphs the extension actually uses:

- `css/all.min.css` (~2KB) — base classes plus one
  `.fa-<name>:before` rule per used icon. Same filename as upstream
  so CI and docs stay valid.
- `webfonts/fa-solid-900.subset.woff2` (~2KB)
- `webfonts/fa-brands-400.subset.woff2` (~1KB)
- `webfonts/fa-regular-400.woff2` (~24KB, kept whole: fontTools
  cannot subset this file, it fails with a glyf table error)

`popup.html` preloads all three fonts so icons are ready on first
paint.

## Adding a new icon

Using a new `fa-*` class alone is NOT enough. A glyph that is not
in the subset renders as blank space, silently. Do all of this:

1. Find the icon's codepoint in the full Font Awesome 6.4.2
   `all.min.css` (`.fa-<name>:before{content:"\fXXX"}`).
2. Add the codepoint to the subset for the style you use
   (solid / regular / brands). The same icon in two styles is two
   different glyphs in two different files — e.g. Longest Running
   uses `fa-solid fa-clock` and Recently Started uses
   `fa-regular fa-clock`; both must exist.
3. Add the `.fa-<name>:before{content:"\fXXX"}` rule to
   `css/all.min.css`. Keep the `.fab` alias rules (the GitHub
   button uses the old `fab fa-github` class).
4. Screenshot-check the icon actually renders. Blank space means
   the glyph is missing from that style's font file.

Regenerate a subset font from the full upstream woff2 with
fontTools (`pip install fonttools brotli`):

```sh
python3 -m fontTools.subset fa-solid-900.woff2 \
  --unicodes=U+F013,U+F007,... \
  --flavor=woff2 \
  --output-file=webfonts/fa-solid-900.subset.woff2
```

Current solid glyphs: arrow-down-short-wide, arrow-down-wide-short,
arrow-up-right-from-square, bug, circle-info, clock, eye, gamepad,
gear, heart, power-off, rotate-left, user, xmark.
Brands glyphs: github, twitch.
Regular (full font): clock, copy.
