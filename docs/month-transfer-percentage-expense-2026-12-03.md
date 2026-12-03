# Month-end transfer and percentage expenses

## Missing December 29/30

The old source-driven occurrence mapping could only generate four Tuesdays/Wednesdays from November 2026. December has a fifth Tuesday, Wednesday and Thursday. The shared transfer planner now includes extra target occurrences by repeating the latest available source date of the same weekday. Ordinary occurrences and intentional mid-month gaps remain unchanged. Repeated candidates are explicitly labeled and individually selectable. All vehicles/services on that final source day remain separate candidates.

Preview and server consume the same planner. Selection tokens contain source assignment ID and target date; the server recomputes allowed dates rather than trusting posted dates. Old source-ID-only submissions continue to map ordinary occurrences. Repeated rows get distinct idempotency keys. Existing exact-copy, vehicle-slot and route-slot protections remain; candidate route-slot conflicts are now shown before submission as well as checked within a submitted batch.

## Percentage expenses

Gider Ekle / Güncelle includes fixed amount or percentage mode. Percentage base is the selected subcontractor's service earnings for the expense date's calendar month, capped at today's end, consistent with live earnings. Optional vehicle narrows this base. It uses subcontractor `pricePerService × serviceCount`, never the client/company price. No expenses are subtracted from the gross base, avoiding circular calculation. Issued financial document snapshots are not rewritten.

The manager-only no-store gross endpoint supplies the preview; save/update recomputes from database data and ignores posted amounts in percentage mode. Rates must be >0 and <=100, with up to four decimal places. Decimal arithmetic rounds the expense to two decimals using half-up. The stored amount is a fixed snapshot, not a dynamically recalculating charge. Calculation details are retained in notes; existing expenses default to fixed mode when edited so merely opening/saving does not recalculate them. No schema migration or historical record rewrite is required.

## Verification

- `node scripts/transfer-percentage-test.js`: December 29–31; weekday preservation; intentional gaps; multiple vehicles; 48 month pairs including leap year and year boundary; exact decimal rounding and invalid rate rejection.
- `node scripts/transfer-percentage-integration-test.js`: guarded to localhost/database 127.0.0.1; manager login; unauthorized gross request rejected; gross 7407.00 from subcontractor prices despite client price 9999; 2.5% expense stored as 185.18 and update to 5% as 370.35; full December transfer yields 31 services; repeated submission still yields 31. Only newly created fixture IDs are deleted in cleanup.
- Production build and type check passed. New/changed feature files pass targeted ESLint.
