# Third-Party Licenses & Trademark Notices

This document records third-party open-source artwork/data licenses and trademark notices for assets bundled in **Check IN Love**.

---

## 1. `vnlogos` — Dish Illustrations, Province Line Icons & Metadata (MIT License)

- **Package:** `vnlogos@0.2.0` (<https://vnlogos.com> · <https://github.com/RinNguyens/vnlogos>)
- **Bundled paths:**
  - `apps/pwa/public/vn/dishes/*.svg` (36 Vietnamese dish icons + 36 round seal stamps)
  - `apps/pwa/public/vn/lines/*.svg` (496 24px province & cultural landmark line icons)
  - `apps/pwa/src/data/vn-assets.ts` (selected metadata derived from `vnlogos/dist/meta.json`)

```text
MIT License

Copyright (c) 2026 Nguyễn Văn Rin

This license covers the source code, build scripts, the data in data/*.json,
and the original artwork drawn for vnlogos in logos/dishes/ and logos/lines/.
It does not cover the bank and brand logos in logos/banks/, logos/brands/ and
extra/logos/, which are trademarks of their owners (see TRADEMARKS.md), nor
the watermarked Pro previews in site/pro/ (see site/pro/NOTICE.md).

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Merchant Brand Logos — Trademark Notice (`apps/pwa/public/vn/brands/*.webp`)

- Curated merchant brand tiles in `apps/pwa/public/vn/brands/` (77 everyday dining, coffee, bakery, convenience, supermarket, and cinema/entertainment venues) are **trademarks and copyrights of their respective owners**. No license to any merchant trademark is granted by MIT or by Check IN Love.
- **Strict nominative identification rules enforced in Check IN Love:**
  1. Rendered solely as small `20–24px` (never `> 28px`) unaltered square tiles next to the merchant's name so couples can identify where a check-in photo was taken.
  2. Never modified, recolored, animated, used as decorative backgrounds, or combined into Check IN Love's own branding, app icon, or paid merchandise.
  3. Check IN Love is not affiliated with, endorsed by, or sponsored by any listed merchant brand.
  4. Bank logos (`logos/banks/`) and paid Pro previews (`site/pro/`) from `vnlogos` are **strictly excluded** and never copied into this repository.
- If a trademark owner requests modification or removal of a brand tile, removing its ID from `apps/pwa/vn-manifest.json` and running `npm run vnlogos:sync` deletes the asset cleanly while preserving historical check-in display names via plain text/initial fallback badges.

---

## 3. Interactive UI Micro-Interactions & Controls (MIT License)

- **Animated Download Pill** (`apps/pwa/src/ui/download-pill.ts`, `apps/pwa/src/styles/10-components/download-pill.css`):
  - From Uiverse.io by `nazar-gavrylyk` — <https://uiverse.io/nazar-gavrylyk/evil-dragon-24>
  - MIT License, Copyright (c) nazar-gavrylyk (Nazar)
- **Animated Sun/Moon Theme Switch** (`apps/pwa/src/ui/theme-switch.ts`, `apps/pwa/src/styles/10-components/theme-switch.css`):
  - From Uiverse.io by `Creatlydev` — <https://uiverse.io/Creatlydev/massive-quail-70>
  - MIT License, Copyright (c) Creatlydev (Samir Yangua Ruiz)
- **Paper-Plane Send Button, Login Micro-Interactions & Emoji Picker** (`apps/pwa/src/ui/send-button.ts`, `apps/pwa/src/styles/10-components/send-button.css`, `apps/pwa/src/styles/20-pages/auth-motion.css`, `apps/pwa/src/ui/emoji-picker.ts`, `apps/pwa/src/styles/10-components/emoji-picker.css`):
  - Adapted from Lucian UX/UI Prompt #005 (<https://lucianlabs.dev/uxui-prompt/#005>), Prompt #062 (<https://lucianlabs.dev/uxui-prompt/#062>) & Prompt #477 (<https://lucianlabs.dev/uxui-prompt/#477>)
  - MIT License, Copyright (c) 2026 Seokwoooo
