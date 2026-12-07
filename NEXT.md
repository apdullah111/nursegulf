# Next run: pick up here

Build passes. Bank: public/bank/index.json lists batch-01..08 (gulf 250, nclex 150, 3 case studies).
Rebuild after editing public/bank/index.json: public/ is copied into dist at build time.
QA hooks: `?item=<id>[,<id>]` pins practice to those items and starts a mock on them.

## Working (screenshots /downloads/shots8, /downloads/shots9)
- 390 practice matrix: stacked cards, choices as labelled rows. No overflow.
- Full 200-item gulf run: item 1 -> 100 -> break -> 101 -> 200 -> submit -> result.
- Exam shell: mcq, sata, cloze, matrix, bowtie (bucket placement scoring), case screens.
- Review with per-option explanations for every type.

## Fix next (both found in the 200-item run)
1. **Per-part clock.** One continuous 270-minute deadline today. Give each part its own 120-minute
   deadline (part index in ExamState, reset `deadline` when a part starts). The break stays inside
   the total. Report the change plainly.
2. **Break counter is static.** `.ex-break-clock` prints "30:00" and never moves. Make it count down
   from the break start, and end the break automatically when it hits zero.

## Then
3. Full self-test: every route, full practice set, refresh mid-exam, back button during exam, 390/1280.
4. Polish: 390 exam nav height; bowtie select text truncation.
5. Rebuild dist.zip for the surge deploy (live site still runs the old light build).
