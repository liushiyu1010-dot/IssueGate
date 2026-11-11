# IssueGate client download page V2

**Goal:** Rebuild the existing portfolio `#download` route from the supplied V2 design kit, reducing excess whitespace and matching its fixed desktop composition.

**Implementation:** The page uses a 1920px canvas, a 1728px content grid, the supplied eight client PNGs and four illustrations, the existing site navigation and footer, accessible screenshot tabs, linked full-size images, FAQ details, and centralized release metadata. All page styling stays scoped to `#download` and its route-specific header/footer treatments.

## V2 requirements applied

- Fixed canvas and column measurements from `layout-spec.md`; narrow viewports clip the canvas without scaling or rearranging it.
- Sections stay compact: hero, capability strip, records/evidence, two workflow cards, three management cards, download band, FAQ, and footer.
- Product screenshots remain complete, preserve their source ratio, and link to the supplied PNG. Detailed previews carry the supplied interface disclaimer; the hero omits an extra caption row to match the compact reference while its alt text identifies the image as a client-interface illustration.
- The records/evidence tabs support pointer and keyboard selection and update the selected image, accessible label, tab state, and image links.
- The header and hero CTAs scroll to the download band with a 92px sticky-header offset; the site route remains controlled by `app.js`. The download route clears the portrait overlay so the fixed canvas can clip while normal vertical scrolling continues.
- Release metadata is centralized. The local release manifest confirms Windows x64 version 1.0.0 and its system requirements, while no public package URL or archive is configured; download stays disabled.

## Verification

- `node tests/download_v2_contract.cjs` — passed.
- `node --check portfolio/download.js` and `node --check portfolio/download-release.js` — passed.
- Source PNGs and deployed page assets are checked for byte identity, PNG signatures, and dimensions.
- `git diff --check` — passed; Git reported pre-existing line-ending normalization warnings for unrelated modified files.
- Browser screenshot verification was not completed. The local `file://` preview request was rejected by browser policy, and this environment prohibits routing around that restriction with another browser or screenshot command. The preview HTML/CSS and assets were reviewed directly.

**Outstanding release information:** No public archive URL, archive size/hash, publication date, or release-notes URL is available. The page correctly shows “下载地址待配置” and keeps download disabled until these details are configured.

