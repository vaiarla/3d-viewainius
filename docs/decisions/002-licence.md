# 002 — Licence: GPL-3.0-or-later

Date: 2026-12-17 · Status: accepted (owner). Nothing had been published under another licence.

**Decision.** The app, the plugin and the starter items are licensed GPL-3.0-or-later, copyright SHA256, MB.
The name "3D Viewainius" and the icon are not part of the licence: a changed version needs its own name and icon.

**Why.** The owner wants the app free to use and improve, but not turned into a closed product or sold under his
name and logo. MIT (the first choice) allows both. GPL keeps every shared version open.

**Considered.** MIT / Apache-2.0: no protection. Source-available, non-commercial (PolyForm): stops resale but is not
open source. Closed: no community fixes, less trust for an unsigned app.

**Libraries.** Checked 2026-12-17 from `app/node_modules`: everything shipped is MIT or Apache-2.0, except
`occt-import-js` (LGPL-2.1) and `@img/sharp-libvips` (LGPL-3.0-or-later). All may be combined with GPL-3.0.
The LGPL ones must stay separate, replaceable files with their licence texts, which npm packages are.

**Consequences.**
- Code from outside contributors stays theirs: changing the licence later needs their consent, or a contributor
  agreement from the start.
- LibreDWG (GPL-3.0-or-later) could now be bundled. It is not: it stays a tool the user installs (Plugins panel).
- Once a version is public under GPL, that version stays GPL.
- A licence does not stop anyone changing their own copy; it governs sharing.
