# Study Tracker - Backend Application

## Main Functionalities of the Web App

### 1. User Onboarding and Personalization

Each app remembers a completed visit independently in the current browser.
On a later visit without an app session, it attempts ULisboa SSO once before
showing the login page; ULisboa may still request credentials if its session
has expired. Explicit logout disables automatic SSO until the user signs in
again. A new browser has no visit history. If an automatic attempt fails,
return to the app in the same tab to reach the manual login screen.

New ULisboa accounts select an avatar immediately after authentication and
then continue to the app. Setup does not ask about notifications or sharing
progress, and existing preferences are not changed.

- **User Account Setup**:
    - Integration with ULisboa accounts for seamless login.
    - Option to set username, avatar, and email manually if ULisboa integration is unavailable.

---

### 2. Core Features

#### 2.1 Dashboard

- Overview of tasks, weekly schedules, and progress statistics.

#### 2.2 Calendar

- Monthly, weekly, and daily views.
- Customizable tags for events (e.g., study, personal, deadlines).
- Filters: **Classes only** shows events with the predefined, non-editable
  `Aula`/`Class` tag (matched by tag ID, so custom or UC tags with similar
  names are excluded); **Recurring only** shows daily and weekly events. When
  both are selected, events must match both
  (`node --experimental-strip-types --test .\tests\calendar-filters.test.mjs`).

#### 2.3 Schedule

- Creation and management of study, class, and personal time blocks.
- Flexibility to move blocks dynamically without re-entering data.

#### 2.4 Task Management

- Prioritized task lists with status updates (e.g., completed, incomplete).
- Subtask management.
- Option to associate tasks with calendar events or schedule blocks.

#### 2.5 Study Tools

- Material organization with infinite folders (similar to Notion).
- Pomodoro timer with customizable break time.
- Rich note-taking features.
- Automatic grade calculation for assessments.

#### 2.6 Statistics

- Insights into energy levels, concentration, task distribution, and progress.

#### 2.7 Achievements and Rewards

- Gamification through trophies and rankings for consistent usage and task completion.
- "Hall of Fame" public profile showcasing achievements.

---

This app combines advanced planning, monitoring, and engagement tools to support students in achieving academic success
and personal growth.

---

## Technical Notes

### Error handling on navigation

The root error boundary and the global error state reset whenever the route
changes, so a transient failure never stays stuck on other pages. Task pages
only escalate `NotAuthorizedError` to the global error; other failures show a
toast or a "task not found" state, and stale responses are ignored after
leaving the page (`routes/tasks/requestGuard.ts`).

### Note persistence

Notes use Tiptap HTML, including formatting, and autosave via
`PUT /study-tracker/users/me/files/{id}` after 1.5 seconds without changes.
The backend commits the content to `st_file.text`; reopening reads it through
the root-files or archives API. `localStorage.recent_notes` stores only shortcut
metadata, not note content.

Writes are serialized. The editor's Back button waits for pending changes to
be saved; failed saves keep the editor open and provide a retry button.
Closing/reloading the browser with unsaved changes shows the browser's warning
where supported. Wait for **Saved** before closing the tab or changing browsers.

Manual cross-browser verification requires a running backend and database:
create a note, add bold/italic/headings/a list, wait for **Saved**, then sign in
to the same account in another browser or private window without local data.
Open the note from the Notes list and verify text and formatting. Check that
the PUT succeeded and the fresh GET response contains the same HTML.
This procedure must not be reported as verified by isolated tests alone.

```powershell
node --experimental-strip-types --test .\tests\note-autosave.test.mjs
```

### Curricular unit folders and search

Creating a curricular unit also creates its Notes folder at
`<academic year> > <n>.º Semestre > <UC name>` (e.g. `2026/2027 > 1.º Semestre > Cálculo`).
Folders are reused, never duplicated. Editing the UC name or period, or renaming
its UC tag, moves or renames the folder together with its notes. Deleting a UC
keeps its folder. Migration `e7f8a9b0c1d2` creates the folders for existing UCs.

The Notes search is available at every level. It searches all folders and
subfolders, including root files, ignores case and accents, and shows each
result's location.

```powershell
node --experimental-strip-types --test .\tests\notes-search.test.mjs
```

The new-event form loads the predefined Study, Class, Self-care, Leisure and
Project tags alongside personal and UC tags. The backend restores missing
default associations for existing accounts. A failed tag request displays a
localized warning and retry button instead of silently showing an empty list.

Grade inputs recalculate the UC progress, scenarios and ECTS-weighted dashboard
average immediately. Grade changes are saved automatically after 800 ms without
typing. Writes for each grade are serialized; failed saves display an error and
leave the values as unconfirmed simulations. Creating/deleting assessments
reloads the data automatically, without a browser refresh.

The padlock marks a grade as final (locked, counted as guaranteed and not
editable) or as a simulation (unlocked). When only one component remains
unlocked, the UC card shows a single summary with the grade needed in it to
reach the target (or the minimum grade if no target is set), rounded up to one
decimal. **See other scenarios** expands the list of final grades from 10 to 20.

```powershell
node --experimental-strip-types --test .\tests\grade-editor.test.mjs
```

### Curricular units by academic period

The period selector is available even before creating the first UC. Select a
semester and an academic year, then save to consult that period. The academic
year field is a combobox: open the list of suggestions (recent years plus
historical records) or type the year. Input is always kept in the `20XX/20YY`
format with consecutive years; typing the first year completes the second one.
When no year is set, the current academic year is prefilled. A new academic
year starts in September (September 2026 – July 2027 is `2026/2027`; August
still belongs to the year that is ending). Failed saves retain the previous view
and the entered draft, with a local error rather than replacing the page.

The UC list, count, ECTS and weighted average use only the selected period.
New UCs inherit it; editing a UC can move it to another period without moving
or losing its grades. The same UC name may appear in multiple periods with
independent assessments and simulations. There is no curricular-year field.
Legacy UCs without a valid migrated period must be explicitly assigned; merely
changing the selector does not assign them or include them in statistics.

Deploy with backend migration `d5e6f7a8b9c0` and its matching ID-based API.
UC tags remain name-based and shared across periods.

```powershell
node --test .\tests\academic-periods.test.mjs .\tests\academic-period-page.test.mjs .\tests\academic-year-combobox.test.mjs .\tests\grade-editor.test.mjs
```

### Statistics and Pomodoro accounting

- Weeks run from local Monday 00:00 to the next Monday (exclusive), using
  the browser's IANA timezone and ISO week-year.
- Focus totals count only active Pomodoro intervals, including interrupted
  sessions. A 50-minute timer stopped after 25 active minutes records 25 minutes.
  Pauses and rest phases do not count; late expiry is capped at the chosen duration.
- Average session duration includes interrupted sessions. Session counts and
  completed cycles belong to the week of session end; focus itself is split
  across week boundaries. Zero-duration starts do not count as sessions.
- The shared controller continues across in-app navigation. Reloading restores
  the active intervals and paused state. Closing the browser cannot establish
  whether a person actually studied: an unpaused timer counts until its deadline.
- Finished records remain in a per-account browser queue until acknowledged by
  the backend. Retries use the same session UUID. Failed requests show an error;
  do not clear browser storage while records are pending. Task time uses the
  existing whole-minute field; focus statistics preserve seconds.
- Calendar charts show **planned** time, clipped to the current week. Inactive
  events are excluded. Each unique tag receives the full event duration, so tag
  totals may overlap. They are not added to measured focus.
- Task counts include recursive subtasks once per identifier, using their current
  completed state and completion date. Reopening a task removes it from the count.
- Energy shows up to 30 local calendar days ending today, starting at the first
  recorded day ever (earlier empty days are hidden), with the latest
  non-future record per day. Weekly mood counts include all raw records.
  Repeated energy associations are descriptive, not proof of causation or habit.
- Old wall-clock focus totals are preserved separately, never relabelled as
  corrected focus because their pauses cannot be reconstructed.

Regression checks (Node 22.13+ with TypeScript stripping):

```powershell
node --experimental-strip-types --test .\tests\statistics.test.mjs .\tests\pomodoro-controller.test.mjs
```

After updating the backend, apply its new Alembic migration before testing
Pomodoro persistence against an existing database.

**Repeat Tutorial** in Settings resets only Study Tracker tutorial completion
and returns to the dashboard to replay onboarding. Page tutorials are shown
again when visiting each page. Challenge tutorial progress and study data are
unchanged.

See [technical notes](technical-notes.md).
