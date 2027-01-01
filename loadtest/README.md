# Load test

Runs a production build of the backend in Docker, held to the CPU of an ECS
task, and sends it a convention's traffic with [k6](https://k6.io). It is an
optional Compose profile: nothing here starts with the other profiles, and it
doesn't use the development database, Auth0 or any deployed environment.

## Run it

```bash
docker compose --profile loadtest build
docker compose --profile loadtest run --rm loadtest
```

The first command is needed after any change to the backend. The second starts
what it needs, including a database with five years of conventions.

Choose a test with `TEST`, and a convention with `CONVENTION`:

| `TEST`               | What it does                                                                     |
| -------------------- | -------------------------------------------------------------------------------- |
| `capacity` (default) | Raises the request rate every 30 seconds until the backend can't keep up         |
| `steady`             | The convention's expected load, with checkouts and check-ins, for 5 minutes      |
| `rush`               | The same, but a minute in, half the attendees also open the site within a minute |

| `CONVENTION`      | Attendees | Phones with the site open | Librarian desks |
| ----------------- | --------- | ------------------------- | --------------- |
| `prime` (default) | 4,000     | 1,000                     | 8               |
| `mini`            | 477       | 119                       | 2               |

`LOADTEST_TASKS` and `LOADTEST_CPUS` set how many backend tasks to run and the
CPU of each. They default to one task with 0.25, and go before the command:

```bash
LOADTEST_TASKS=4 LOADTEST_CPUS=0.5 \
  docker compose --profile loadtest run --rm -e TEST=rush -e CONVENTION=mini loadtest
```

Remove everything afterwards, which also deletes the test data:

```bash
docker compose --profile loadtest rm --stop --force
```

> [!WARNING]
> Don't use `docker compose down -v` for this. It deletes the development
> database's volume too.

## Read the results

A phase passes if 95% of its requests took under a second and fewer than 1%
failed. `capacity` is meant to end in a failed phase, so k6 reports crossed
thresholds and exits with an error. What counts is the last line, such as
"Kept up at 20/s".

Your computer's cores are probably faster than Fargate's, and its memory-backed
database is faster than RDS. Use the results to compare one version or setting
with another, not as the capacity of production. Runs vary, so repeat them
before trusting a small difference.

To see which queries cost the most:

```bash
docker compose --profile loadtest exec loadtest-db psql -U loadtest -c \
  'SELECT calls, round(mean_exec_time::numeric, 1) AS ms, round(total_exec_time::numeric) AS total_ms, left(query, 150) AS query
   FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10'
```

To compare with another version, check it out in another directory and build
from there. Start from an empty database, as it may have different migrations:

```bash
docker compose --profile loadtest rm --stop --force
LOADTEST_CONTEXT=../other-checkout docker compose --profile loadtest build
docker compose --profile loadtest run --rm loadtest
```

## Adjust it

Only the attendance comes from real numbers. The rest are guesses, so set them
to what you see at a convention:

| Variable          | Default                | Meaning                                               |
| ----------------- | ---------------------- | ----------------------------------------------------- |
| `ATTENDEES`       | The convention's       | Attendance                                            |
| `OPEN_SHARE`      | `0.25`                 | Share of attendees with the site open at once         |
| `RUSH_SHARE`      | `0.5`                  | Share who open it in the `rush` test                  |
| `STATIONS`        | The convention's       | Librarian desks                                       |
| `MINUTES`         | `5`                    | Length of `steady` and `rush`                         |
| `STEPS`           | `5,10,15,20,30,40,...` | Requests per second of each `capacity` step           |
| `STEP_SECONDS`    | `30`                   | Length of each `capacity` step                        |
| `WARM_UP_SECONDS` | `30`                   | Light traffic first, not counted. A cold task is slow |

The split between pages is at the top of [`script.js`](script.js), and the size
of the library and its history is at the top of [`seed.sql`](seed.sql).

## What it leaves out

- The dashboard (Next.js) tasks, which render some pages and need Auth0.
- Cover art, which CloudFront caches.
- CloudFront, the WAF, the load balancer and scaling up under load. Those need a
  test on AWS.
