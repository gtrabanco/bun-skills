# Temporal: the Date replacement (ES2027; Bun ≥ 1.3+/1.5 — probe first)

`Temporal` is stage-4 (ES2027) and shipping in modern engines. Bun implements the full
9-namespace global (verified on 1.5: Duration, Instant, Now, PlainDate, PlainDateTime,
PlainMonthDay, PlainTime, PlainYearMonth, ZonedDateTime). Node ships it in 26.x era.
Availability check: `typeof Temporal !== "undefined"`.

## One-paragraph model

| type                               | represents                      | examples                            |
| ---------------------------------- | ------------------------------- | ----------------------------------- |
| `Temporal.Instant`                 | an exact UTC point (nanosecond) | a log timestamp                     |
| `Temporal.ZonedDateTime`           | instant + calendar + timezone   | "2026-12-18T10:00 in Europe/Madrid" |
| `Temporal.PlainDate/Time/DateTime` | wall-clock, no zone             | a birthday, "every day at 09:00"    |
| `Temporal.Duration`                | a length of time                | "PT2H30M", between two instants     |
| `Temporal.PlainYearMonth/MonthDay` | month/year, recurring day       | "2026-12", "12-25"                  |

Immutability everywhere: every operation returns a new object (no `Date` mutation traps).

## Replacements

| old                                                                  | Temporal                                                             |
| -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `new Date()`                                                         | `Temporal.Now.instant()` or `Temporal.Now.zonedDateTimeISO(tz)`      |
| `Date.now()`                                                         | `Temporal.Now.instant().epochMilliseconds`                           |
| `new Date(iso)` + `toISOString`                                      | `Temporal.Instant.from("2026-12-18T10:00:00Z")`, `.toString()`       |
| `new Date(y, m, d, tzOffset)` (minefield: 0-based months, UTC-shift) | `Temporal.ZonedDateTime.from({ year, month, day, hour, timeZone })`  |
| `date.getTime() + 86400e3` (DST bugs)                                | `date.add({ days: 1 })` (calendar/DST-correct)                       |
| `moment.duration`                                                    | `Temporal.Duration.from({ hours: 2, minutes: 30 })`                  |
| `Intl.DateTimeFormat` formatting                                     | `zdt.toLocaleString("en-GB", { dateStyle: "long" })`                 |
| day-of-week / compare / range                                        | `zdt.dayOfWeek`, `Temporal.PlainDate.compare(a, b)`, `.since/.until` |

```ts
// "Next 3 business-days reminders" — unrepresentable with Date
const start = Temporal.PlainDate.from({ year: 2026, month: 12, day: 18 });
let d = start;
for (let i = 0; i < 3; i++) {
  d = d.add({ days: 1 });
  if (d.dayOfWeek >= 6) d = d.add({ days: d.dayOfWeek === 6 ? 2 : 1 }); // skip weekend
  console.log(d.toString());
}
```

## Bun/Node interop

- `Bun.nanoseconds()` for process-relative _timing_ (monotonic), not wall time.
- `Temporal.Instant.epochMilliseconds` ↔ `Date.now()` for legacy boundaries.
- Serialization: `.toString()` round-trips losslessly; for JSON, store `Instant` strings
  (ISO-8601 UTC) or `{ epochNanos }`; for zone-aware display, store zone id alongside.
- Databases: postgres timestamptz → `Instant` (or ZonedDateTime w/ session tz); SQLite TEXT
  ISO strings parse via `Instant.from`.

## Fallback policy

Ship without `Temporal` for old Node (< 26)? Keep `date-fns` behind a tiny wrapper
(`dateOps.ts`) and swap the implementation — the wrapper is the migration path; do not
rewrite call sites per-API.

## Common bugs it deletes for you

```ts
// Date bug: months are 0-based; a December date is month 11
new Date(2026, 12, 18); // → 2027-01-18 (!!)
Temporal.PlainDate.from("2026-12-18"); // → 2026-12-18

// Date bug: getTimezoneOffset across DST changes
new Date(2026, 2, 30).getTimezoneOffset();
// Temporal: .getTimezoneOffset() doesn't exist; arithmetic is zone-correct by construction
zdt.add({ days: 1 }).hour; // across DST: still the "same time" wall clock
```
