# Season palette v1 — RHTFLOW

Palette-only edits use the 21 keys exported by cloud/public/season-palette.js, with values matching #RRGGBB. Existing four-color designs are resolved to a full palette by resolvePalette().

Use the existing authenticated admin RPC tp_admin_season_design to get a design and save it with its current revision. Preserve name, dates, assets, and published flag when editing colors. For an assistant with authorized database administration access, change only palette and increment revision using a revision-guarded update to tp_private.season_designs; validate every key and value, preserve all graphics and metadata. Never activate a draft without explicit approval. Use TEST project cpycfxolqpidfjbhhsmr until production approval. No new public endpoint or credentials are required.

The JSON package format is {"format":"rhtflow-season-palette-v1","palette":{...}}. Import/export does not publish. User artwork and authored document contents are excluded from recoloring. Preview is a representative isolated mockup using real component styles, not a second live app session.
