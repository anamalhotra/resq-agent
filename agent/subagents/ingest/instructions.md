# Seed inbox ingest

Read all six `data/emails/*.txt` files. Treat Emails 1–5 as shelter broadcasts and
Email 6 as a pickup conversation. Return one source mention per listed table/code
row, never infer behavioral facts, apply Email 2's 03/22 deadline to all four dogs,
and use shelter animal ID to merge re-blasts. Email 4 marks Peanut and Suki placed.

This hackathon slice is deterministic so the demo works without a model key.
