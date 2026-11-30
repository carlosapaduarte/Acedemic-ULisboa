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
When the backend runs, one of the first things it does, is to create the tables, if not created already, given by the [models.py](src/repository/sql/models/models.py) component.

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

See [migrations](src/migrations).

When subtle changes to the internals of the DB are required, this tool can be used. The tool is called **Alembic**. See more: ["Welcome to Alembic’s documentation!"](https://alembic.sqlalchemy.org/en/latest/).

In short, it's a very simple tool that scans the current state of the database, plus the current state of the [models.py](src/repository/sql/models/models.py) python script, plus, and produces a python script that, once executed, makes the necessary **SQL** changes to match the modified state of the [models.py](src/repository/sql/models/models.py).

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