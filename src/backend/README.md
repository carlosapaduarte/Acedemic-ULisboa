# Backend Notes

## Architecture

The design of the backend can be divided in three main components:

- [Router](src/router);
- [Services](src/service);
- [Repository](src/repository).

### Router

Uses the [FastAPI](https://fastapi.tiangolo.com/) library, to build a web server.

This component handles external HTTP(s) requests, converts data structures between input/output DTOs and domain. It's also resposible to catch any existent raised exceptions, converting them to the appropriated error codes.

[main.py](src/main.py) specifies the router configuration, plus the exception conversion to the respective error reply messages.

### Services

Manage domain logic, for instance validations, and interacting one or multiple times with the DB to retreive or/and persisit data.

### Repository

Responsible for all the interaction with the external or internal database.
Duo to time constraints, at the moment of writing, the internal repository implementation is quite incomplete.

On the other expectrum, the SQL implementation uses the [SQL Model](https://sqlmodel.tiangolo.com/) library, to interact with the external DB implementation. For separtion of concerns, this component abstracts all the logic and data structures required for the interaction with the database. In particular, the [models.py](src/repository/sql/models/models.py) contain all the model classes that represent tables in the external [Postgres SQL](https://www.postgresql.org/) database.\
When the backend runs, it creates missing tables from the models. This does not
update existing columns: apply Alembic migrations before starting a new backend
version against an existing database.

Inside each of these three components, three more components exist:

- Commons;
- Acedemic Challenge;
- Study Tracker.

As the names imply, both the `Acedemic Challenge` and the `Study Tracker` corresponds to components from each of the frontend applications. The `Commons` handles operations that support both applications, such as user creation, log-in, etc.

To ease the reading of the model, the following diagram displays a ERM representation: ![model.png](src/model.png).\
The source code is also available ![here](src/model.drawio.png).

## Program Flow

A typical request is handled by the router. Depending on the request, the router calls the services to full-fill the request, which handle the request logic. When a request, which typically does, requires interaction with storage (external or internal), the service calls the repository component.

## Data Structures

There are three types of data structures in the code base:

- DTOs: [Input](src/router/study_tracker/dtos/input_dtos.py) and [Output](src/router/study_tracker/dtos/output_dtos.py) DTOs;
- [Domain](src/domain);
- [Models](src/repository/sql/models/models.py).

The argument for the separation between the `DTO`'s, and the [Domain](src/domain) classes/data strcutures, is to avoid acidental break-changes in the API, which directly affects client applications that consume it. **If a domain class needs to be changed, it doesn't mean that the DTO will too.**

The classes inside [Models](src/repository/sql/models/models.py) resemble a typical `CREATE_TABLES.slq` file, but written in python, which defines the Postgres SQL tables.

## Migrations

See [migrations](migrations).

When subtle changes to the internals of the DB are required, this tool can be used. The tool is called **Alembic**. See more: ["Welcome to Alembic’s documentation!"](https://alembic.sqlalchemy.org/en/latest/).

In short, it's a very simple tool that scans the current state of the database, plus the current state of the [models.py](src/repository/sql/models/models.py) python script, plus, and produces a python script that, once executed, makes the necessary **SQL** changes to match the modified state of the [models.py](src/repository/sql/models/models.py).

### Optional task priority

Revision `b2c3d4e5f6a7` allows `st_task.priority` to be null without changing
existing priorities. Apply `python -m alembic upgrade head` from `src\backend`
before running the updated backend. Older backend versions require a non-null
priority: the downgrade fails if any tasks have no priority, rather than
silently assigning one. Resolve those tasks explicitly before rolling back.

### Curricular unit grade states

Revision `c4d5e6f7a8b9` allows grades to be absent and persists their definitive
status and the user's academic period. Apply the migration before deploying
the updated applications. Existing non-zero grades become unlocked simulations.
Existing zero values become absent because the old schema did not distinguish
an unfilled grade from a real zero; students must re-enter any real zeros.
Back up the database before upgrading. Downgrading converts absent grades to
zero and discards lock and academic-period data, so it cannot recover the
original distinction or preserve the new state.

### Curricular unit academic periods

Revision `d5e6f7a8b9c0` gives each UC a stable numeric ID, academic year and
semester. Back up the database, stop backend workers and apply
`python -m alembic upgrade head` from `src\backend` before deploying the matching
frontend and backend together: UC mutation and grade routes now take UC IDs
instead of names. Same-name UCs are allowed in different periods, with
independent assessments. New UCs require semester 1 or 2 and a consecutive
four-digit academic year, such as `2026/2027`; curricular year is not tracked.

Existing UCs inherit their owner's saved period only if it is valid. Otherwise,
they retain their grades and appear in an explicit assignment section, outside
period statistics. Changing the selected profile period never moves or assigns
UCs. Invalid historical profile preferences can still be read for explicit
correction, but cannot be saved again. UC IDs and grade values/locks remain
unchanged when renaming or moving a UC.
UC tags remain shared by name across the user's periods; renaming a tag renames
all associated same-name UCs. A conflicting existing tag/name is rejected rather
than merging tags or losing event associations.

`GET /study-tracker/users/me/curricular-units` returns all UCs, including
unassigned records. Supply both `semester` and `academic_year` to filter it.
The frontend loads all records for year suggestions and legacy assignment, then
filters its list, ECTS totals, count and average by the saved selection.

Downgrading to `c4d5e6f7a8b9` removes UC period associations and numeric IDs, but
preserves grade data. It refuses to proceed if a user has same-name UCs, because
the old schema cannot represent them. Resolve such duplicates explicitly before
rollback; do not delete assessment history merely to bypass this safeguard.

### Shared user metrics

Revision `a8c9d0e1f2b3` moves all eleven metric columns from `user_metrics`
into `"user"` for both applications. It copies and checks every value before
dropping the old table, in a PostgreSQL transaction. Users without a metrics
row receive zero counters, an empty completed-challenges array and null dates/
level. Identity, profile, tutorial progress, notes, challenge history, badges
and leagues are not removed or reset. The existing metrics/profile API
contracts remain unchanged, including `user_id` in `/gamification/metrics/me`.
The domain `User.metrics` is now a metric-only view, not an ORM relationship;
the existing ER diagrams predate this schema change.

**Stop both apps and all backend workers/jobs before upgrading.** Back up the
database and verify the backup can be restored to a separate database first.
Old backend code cannot run after the table is removed. From the repository
root, with Python 3.12 and PostgreSQL client tools installed:

```powershell
Set-Location .\src\backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r .\src\requirements.txt
# Replace the user/database names; use the same host/port as the backend .env.
pg_dump --host "localhost" --port 5432 --username "<database-user>" --dbname "<database-name>" --password --format custom --file ".\before-user-metrics-merge.dump"
if ($LASTEXITCODE -ne 0) { throw "Database backup failed" }
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw "Database migration failed; do not restart the backend" }
.\.venv\Scripts\python.exe -m alembic current
```

The configured database must include `a8c9d0e1f2b3` before restarting the matching
backend. Confirm `"user"` contains the migrated values and `user_metrics`
does not exist. Do not substitute `SQLModel.metadata.create_all()` or
`alembic stamp` for the migration.

On a completely empty database, the existing migration
`2e72575386ec` attempts to create `_user_badge_uc` twice and fails before
reaching this revision. This predates the metrics merge; the command above is
for an existing database whose earlier Alembic migrations were already applied.
Do not bypass or stamp the failure on a real database.

For rollback, stop writes again and run
`.\.venv\Scripts\python.exe -m alembic downgrade e6a7b8c9d0e1` before restoring
the matching older backend code. Downgrade copies the current values back to
`user_metrics`, including counters updated after the upgrade. It creates a row
for every user; historical absence of a row is not retained. If recovery from
backup is necessary, restore the verified dump into a separate empty database
with `pg_restore --exit-on-error`, check it, and point the matching backend at
that database. Restoring a backup loses writes made after that backup.

Run the focused tests from `src\backend`:

```powershell
$env:PYTHONPATH = ".\src"
$env:SQLALCHEMY_DATABASE_URL = "sqlite://"
.\.venv\Scripts\python.exe -m unittest discover -s .\tests -p "test_user_metrics*.py"
```

The PostgreSQL tests are skipped unless `MERGE_TEST_DATABASE_URL` points at a
**dedicated test database**, never production. Configure it locally (for
example, a password-free `postgresql://localhost/metrics_merge_test` with
credentials in the PostgreSQL password file), then rerun the command. The tests
create and clean up uniquely named schemas; the test role needs schema-creation
permissions. They exercise upgrade/downgrade, all field values, missing metrics,
preservation of notes/badges/profile, rollback on verification failure, and
concurrent Pomodoro/profile writes. Unit tests or generated SQL alone do not
verify a real PostgreSQL migration.

## Time Management

Note HTML is persisted in `st_file.text` by the file-update repository transaction
and returned in the file/archives DTOs. To verify persistence through a fresh
database connection, run with the backend dependencies installed:

```powershell
$env:PYTHONPATH = ".\src"
python -m unittest discover -s .\tests -p "test_note_persistence.py"
```

These tests use a temporary SQLite database and the real repository and DTO
mapping. They do not replace the cross-browser acceptance check documented
in the Study Tracker README.

Predefined tags (Study, Class, Self-care, Leisure and Project) are ensured by the
shared `ensure_predefined_user_tags` helper during account creation and when
listing user tags. Existing accounts missing links are repaired automatically,
including local development accounts. Existing SSO default tags and custom/UC
tags are preserved; private tags belonging to other users are never adopted.
Predefined (non-custom, non-UC) user tags cannot be deleted or renamed through
the API (HTTP 403). Their colors remain editable.

### Study Tracker focus sessions

`POST /study-tracker/users/me/focus-sessions` accepts a session UUID, UTC epoch
`ended_at`, `planned_seconds`, `completed`, ordered active `intervals`, and owned
`task_ids`. Duplicate identical UUID submissions do not increment task minutes
or completed-cycle counters again; conflicting payloads return HTTP 409.
Session creation, task minutes, and cycle count commit together. Badge evaluation
can be retried after a committed session without counting the session again.

`GET /study-tracker/users/me/statistics/focus-sessions?timeZone=Europe%2FLisbon`
splits active intervals at local Monday boundaries and returns ISO year/week,
focus minutes (`total`), average active session minutes, recorded session count,
and completed cycle count. A session's average/count belongs to its end week.
Historical wall-clock totals are exposed only as `legacyMinutes`.

Existing databases require migration `e6a7b8c9d0e1`:

```powershell
Set-Location .\src\backend
python -m pip install -r .\src\requirements.txt
python -m alembic upgrade head
$env:PYTHONPATH = ".\src"
python -m unittest discover -s .\tests -p "test_focus*.py"
```

The `tzdata` dependency supplies IANA timezones on Windows. The old
`week-study-time-session` endpoints are legacy wall-clock APIs and are not used
by the corrected Pomodoro frontend.

In python, duo to the [datetime](https://docs.python.org/3/library/datetime.html) python type, which defines a timestamp as the number of seconds elapsed from **1970**, all requests that require a timestamp, should be made in this format, i.e., as the elapsed number of seconds from 1970.

## Instructions to Run

Before anything, make sure to create a `venv` environmnet, and run:

```bash
$ python3 requirements
```

Check the interactive API documention on: `http://<IP>:<PORT>/docs`.