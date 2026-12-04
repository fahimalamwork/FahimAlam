# ganjaam.com

Personal site of Fahim Alam — Solutions Engineer based in Charlotte, NC.

Static HTML/CSS/JS on GitHub Pages, served at [ganjaam.com](https://ganjaam.com). No build step.

## Local preview

```bash
python3 -m http.server 4000
# open http://localhost:4000
```

## Design

"Ledger": chalk ground (`#f3f3ef`), graphite ink (`#111111`), one signal-orange accent (`#e5481b`, `#b83a12` for text).
Space Grotesk for display, Inter for body, JetBrains Mono for labels.

Two 3D pieces, built with three.js on its WebGPU renderer (it falls back to WebGL 2 by itself where WebGPU isn't available):

- Home: the "itemized" receipt prints out of a slot, curls at the end and leans toward the pointer.
- Lab (wider than 760px): the contact sheet is a table of prints that are dealt in, lift on hover and focus, and slide off when filtered.

Both load after the page has painted, and both sit on top of real HTML (the receipt text, the frame buttons), so the page
works and reads the same without them. They are skipped under `prefers-reduced-motion`, with Save-Data on, or without WebGL,
and the HTML version shows instead. Other motion: section rules draw in, project tiles fade up once, small hover lifts.

## Structure

- `index.html` — main page: receipt hero, project tiles ("Line items"), about + tools, experience, contact
- `styles.css` — styles for the main page (tokens at the top)
- `main.js` — mobile menu, experience expand/collapse all, section-rule and tile reveal
- `assets/js/receipt3d.js` — the 3D receipt; reads its lines from the HTML receipt in `index.html`
- `assets/js/three.webgpu.min.js` — three.js r187 (MIT), trimmed to the parts used, shared by both 3D pieces
- `lab/` — the Lab: all 15 projects as a contact sheet with filters and a detail loupe
  - `lab/lab.js` — the `PROJECTS` array at the top holds every frame; rendering, filters, arrow-key stepping, `#id` deep links
  - `lab/styles.css` — Lab styles
  - `lab/table3d.js` — the 3D table of prints; places the real frame buttons over each print
- `assets/shots/` — one 1200×750 screenshot per live project, named by its Lab `id`; used on the project cards and Lab frames
- `assets/` — headshot and résumé PDF
- `assets/og-home.jpg`, `assets/og-lab.jpg` — 1200×630 link-preview cards used by the `og:image` / `twitter:image` tags
- `CNAME` — custom domain for GitHub Pages
- `.nojekyll` — GitHub Pages serves files as-is

## Editing Lab projects

Each entry in `PROJECTS` (`lab/lab.js`) looks like:

```js
{
  id: 'kebab-id',
  name: 'Display Name',
  kind: 'product',              // product | client | play | dev — drives the filters
  url: 'https://example.com',   // live site; use null plus `status: '…'` when there is no public link
  shot: true,                   // shows assets/shots/<id>.jpg; omit to show the status placeholder
  tagline: 'One-line hook',
  description: '2–3 sentence project description.',
}
```
