## ADR-001 | 2026-12-29 | Manage twincircuit through Z-Platform

Build the game kernel independently of the live Deno server. Keep
original assets, controller mappings and the registered LAN port.

Keep app.toml as the primary declaration. Run just test for the local
checks and zp doctor twincircuit before delivery. Clean preserves
generated platform files in a dated backup.
