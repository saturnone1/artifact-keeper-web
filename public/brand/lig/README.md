# LIG internal edition

This branch applies the LIG palette to the existing theme classes in
`src/app/globals.css`. Light uses #F4F7FB behind white cards. Neutral light
uses a white canvas. Dark uses #101D32 behind #192B46 cards. System follows
the operating system. All modes retain #002F6D navigation. The existing
theme preference, routes, permissions and language menu are shared.

## Fonts

Unmodified WOFF2 files and their notices come from the
[LIG reference pack](https://github.com/saturnone1/lig-brand-resource-pack)
(v2026.12.31.2, fonts directory). Keep both SIL OFL 1.1 notices with copies.

- [Pretendard](https://github.com/orioncactus/pretendard) Regular, Medium,
  SemiBold and Bold for interface text. See [LICENSE](fonts/LICENSE).
- [Montserrat](https://github.com/JulietaUla/Montserrat) Bold for product
  headings and statistics. See [OFL.txt](fonts/OFL.txt).

CSS loads the weights on demand from this origin with swap and system
fallbacks. Code uses the local monospace stack.

## Internal artwork

© LIG Defense & Aerospace and (주)LIG. All rights reserved.
The [corporate identity](https://www.ligdefenseaerospace.com/news/ci.do)
and [site artwork](https://www.ligdefenseaerospace.com/main.do) remain
the property of their respective owners. The reference pack confers no
permission or endorsement. Obtain authorization before internal deployment.
Never commit or publicly distribute the originals, branded screenshots,
containers or build outputs containing them.

All builds use Mnemosyne application icons. Public builds use a text credit
for LIG. For an authorized internal build only, copy the white transparent
`logos/logo.png` unchanged to the ignored `public/brand/lig/private/logo.png`.
It appears alongside the Artifact Keeper credit in the navy sidebar and
authentication footers.

Set `NEXT_PUBLIC_LIG_ARTWORK=true` during `npm run build` or `npm run dev`.
Keep each mark intact, at its supplied aspect ratio and separate from the
product name. Use a clean checkout for public builds. Every file under public is served
and copied into the deployment even when this flag is unset.
