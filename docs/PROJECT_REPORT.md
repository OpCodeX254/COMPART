# COMPART: A Pairwise-Comparison Survey Tool for Ranking Programming Tasks by Difficulty

**Project report (current scope)**

---

## Contents

1. Abstract
2. Introduction
3. Scope
4. Methodology
5. System Overview and Architecture
6. Data Model
7. Workflow
8. Pairwise Comparison and Ranking
9. Testing and Results
10. Deployment
11. Limitations and Future Work
12. Conclusion
13. References
- Appendix A: Changes from the Original Report

---

## 1. Abstract

Deciding how difficult a programming task is remains a critical and largely subjective activity.
Absolute ratings ("rate this task from 1 to 5") are time consuming and inconsistent, because each
person interprets the scale differently. COMPART addresses this by collecting *pairwise*
judgements: participants are shown two programming tasks at a time and only have to say which one
is harder. The collected comparisons are then processed by a pairwise ranking algorithm, chosen by
the administrator from six available methods (Bradley–Terry, Elo, Glicko, TrueSkill, a Bayesian
lower-bound score and plain win rate), and every task is assigned a ranked difficulty class.

The original SurveyClass system combined this survey platform with a machine learning classifier
that predicted difficulty from extracted code features. The current project keeps and extends the
survey and ranking part, and removes the feature extraction and machine learning part.

## 2. Introduction

COMPART is a web application for collecting human judgements about the relative difficulty of
programming tasks and turning those judgements into difficulty classes. The current task bank
consists of Python programming problems, each with a description, a reference solution and an
initial (author-assigned) difficulty.

The motivation is unchanged from the original report. Traditional absolute rating surveys suffer
from subjectivity and inconsistency. Pairwise comparison is more reliable because a participant only
chooses the harder task out of two, which reduces individual scale bias. Aggregating many such
choices with a statistical ranking model produces a consistent, data-driven ordering of the tasks.

### 2.1 Purpose

The purposes of this document are to:

- describe the scope of the current system and how it differs from the original SurveyClass design;
- describe the architecture, data model and workflow;
- describe the ranking methodology, including the six supported ranking algorithms;
- record the limitations and the planned future work.

### 2.2 Assumptions

- Task solutions are Python code and are shown to participants as text; they are not executed or
  analysed by the system.
- Participants are registered by an administrator before a survey is created.
- Classification accuracy against an external ground truth is not evaluated (as in the original
  report, where accuracy was explicitly not the focus).

## 3. Scope

### 3.1 In scope (current system)

- Administrator authentication (JWT access and refresh tokens, passwords hashed with argon2).
- Task set and task management: manual creation and CSV bulk upload
  (`description, solution, initial_score`).
- Participant management: manual creation and CSV bulk upload
  (`email, name, designation, location, institution`).
- Survey creation over one or more task sets, with two administrator-configurable parameters:
  number of difficulty classes and number of pairs per participant.
- A unique access code (UUID) for every participant in every survey.
- Survey participation: access code + email validation, followed by randomly generated, non-repeating
  task pairs where the participant clicks the harder task.
- Survey monitoring: per-survey counts of participants who have not started, are in progress, or have
  finished (shown as a pie chart), and reminder emails containing the access code for participants
  who have not finished.
- Excel (`.xlsx`) export of the pairwise results of a survey.
- Ranking with a choice of six algorithms, which writes a ranked difficulty class to every compared task.
- Docker Compose deployment (open-source copy, see Section 10).

### 3.2 Out of scope (removed compared with the original report)

- Automatic extraction of ten code features per problem (e.g. cyclomatic complexity, loop nesting).
- The machine learning classifier (Random Forest with SMOTE balancing), its training and evaluation
  (precision, recall, accuracy report).
- The separate FastAPI classifier server.
- The public "Check Difficulty" page where an end user could submit a new problem and receive a
  predicted difficulty. The *End User* actor therefore no longer exists.

The removed items are discussed in Section 11.

## 4. Methodology

The methodology follows the first half of the original pipeline:

1. Administrators upload tasks into task sets and register participants.
2. Administrators create a survey over selected task sets.
3. Each participant completes a fixed number of pairwise comparisons, each time choosing the harder task.
4. The comparisons are aggregated by a ranking algorithm selected by the administrator.
5. The resulting scores are split into difficulty classes, and each task's ranked class is stored next
   to its initial (author-assigned) difficulty.

The original report fixed the ranking algorithm (Bradley–Terry), the number of comparisons per
participant (20) and the number of classes (3: Easy, Medium, Hard). The original *Future Work*
chapter listed "Choice of Ranking Algorithms" and "Customizable Survey Configurations (Number of
Classes, Number of Comparisons per Survey)" as planned features. The first and, at the data-entry
level, the second of these are now implemented. Both settings have server-wide defaults that can be
changed through environment variables (Section 10.1).

## 5. System Overview and Architecture

### 5.1 Components

| Component | Technology | Responsibility |
|---|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind CSS, Recharts, SheetJS (`xlsx`) | Landing page, admin dashboard (Profile, Manage Tasks, Survey Management, Participants, Rank Tasks, Reports), participant survey pages |
| Backend API | NestJS 10, Prisma 5, Passport JWT, Swagger (served at `/docs`) | Users/auth, tasks and task sets, participants, surveys, survey responses, reports, ranking orchestration |
| Database | MongoDB (accessed through Prisma; Prisma requires a replica set) | Persistent storage of all entities |
| Ranking scripts | Python 3 + NumPy, one script per algorithm | Compute scores and difficulty classes from comparisons |
| Mail | Nodemailer over SMTP (configured through environment variables) | Survey access code / reminder emails |

The backend runs a ranking script as a child process (`python3 <script>`), passes it the
comparisons, and reads a JSON list of `{id, score, difficulty}` back from standard output. In the
open-source copy the scripts live in `backend/ranking/` and read the comparisons from standard
input (previously they were passed as a command-line argument from `backend/ranking algorithm/`).
The list of available algorithms shown in the dashboard is obtained from the backend
(`GET /config`, which lists the scripts that are installed).

### 5.2 Architecture diagram

```mermaid
flowchart LR
    Admin([Administrator]) -->|browser| FE
    Participant([Survey participant]) -->|browser| FE

    subgraph Client
        FE[React + Vite frontend<br/>admin dashboard and survey pages]
    end

    subgraph Server
        API[NestJS REST API<br/>users, tasks, participants, surveys]
        RANK[Python ranking scripts<br/>BT, Elo, Glicko, TrueSkill,<br/>Bayesian, win rate]
    end

    DB[(MongoDB<br/>via Prisma)]
    SMTP[[SMTP server]]

    FE -->|HTTP / JSON, JWT for admin routes| API
    API --> DB
    API -->|spawn python3, comparisons in,<br/>id/score/difficulty JSON out| RANK
    API -->|access code / reminder emails| SMTP
    SMTP -.->|email| Participant
    FE -->|xlsx export, client side| Admin
```

### 5.3 Relation to the original architecture

The original report modelled problem management, participant management, survey management and the
classifier with a Pipe-and-Filter archetype and the survey component with MVC. The
problem/participant/survey management pipelines (parse input, validate, save) still describe the
CSV upload paths, and the survey component still separates the view (comparison page), controller
(NestJS controller) and model (Prisma). The classifier pipeline (input, feature extraction, machine
learning) has been replaced by the ranking step, which is a simpler filter: comparisons in, scores and
classes out.

## 6. Data Model

The data model is defined in `backend/prisma/schema.prisma`. Relationships are stored as ObjectId
references; Prisma relations are not declared.

| Collection | Main fields | Notes |
|---|---|---|
| `users` | email (unique), password (argon2 hash), username, name, refreshToken (hash), sessionId | Administrators. Corresponds to *Admin* in the original schema. |
| `taskSets` | name, uploader_user_id | Corresponds to *ProblemSets*. |
| `tasks` | taskSet_id, uploader_user_id, description, solution, initial_score (Int), ranked_score (Int, nullable) | Corresponds to *Problems*. The single `score` field was split into `initial_score` (0 = Easy, 1 = Medium, 2 = Hard) and `ranked_score` (class assigned by the ranking step). |
| `participants` | email (unique), name, designation, location, institution | `designation` and `institution` are new compared with the original schema table. |
| `surveys` | name, taskSet_ids[], classes, pairsPerSurvey, created_by | `classes` and `pairsPerSurvey` are new. |
| `surveyParticipations` | survey_id, participant_id, survey_access_code, status | Corresponds to *Participate*. `status` counts answered pairs and drives the survey statistics. |
| `surveyResponses` | surveyParticipation_id, task_1_id, task_2_id, difficult_task_id (nullable), createdAt | One row per generated pair; `difficult_task_id` is filled when the participant answers. |

```mermaid
erDiagram
    users ||--o{ taskSets : uploads
    users ||--o{ surveys : creates
    taskSets ||--o{ tasks : contains
    surveys }o--o{ taskSets : "draws tasks from"
    surveys ||--o{ surveyParticipations : has
    participants ||--o{ surveyParticipations : "takes part via"
    surveyParticipations ||--o{ surveyResponses : "is assigned"
    tasks ||--o{ surveyResponses : "appears in"
```

No code-feature collection exists in the current schema. The code-feature fields described in the
original report (ten extracted features such as cyclomatic complexity and loop nesting) and the
earlier `criteria`/`criteriaSets` naming in the project history have been replaced by `tasks` and
`taskSets`.

## 7. Workflow

### 7.1 Administrator

1. **Log in** with email and password. The API returns an access token (valid 1 day) and a refresh token.
2. **Manage tasks.** Create a task set, then add tasks to it one by one (description, solution code,
   initial difficulty Easy/Medium/Hard) or upload a CSV file with the columns
   `description, solution, initial_score`. Solutions are stored exactly as entered; multi-line code
   in a CSV must be quoted.
3. **Manage participants** one by one or with a CSV file
   (`email, name, designation, location, institution`).
4. **Create a survey.** Choose a name, one or more task sets, the number of difficulty classes
   (default 3) and the number of pairs per participant (default 20). On creation, a survey
   participation with a fresh UUID access code is created for **every registered participant**.
   In the open-source copy, survey creation is validated so that the requested number of pairs
   cannot exceed the number of distinct pairs available. If email is configured, invitations with
   a personal survey link are sent at once; otherwise the administrator copies the access codes (or
   downloads them as CSV) from the survey page. Participants registered later can be added to an
   existing survey.
5. **Monitor the survey.** Search surveys by name and view, for each survey, its task sets and the
   numbers of participants who have not started, are in progress, or have finished.
6. **Send reminders.** One click emails every participant who has not finished, including their access
   code.
7. **Export a report.** The Reports page downloads an Excel file
   (`<survey name>_report_<date>.xlsx`) with one row per distinct task pair: both task descriptions,
   the total number of comparisons, and how many times each task was chosen as harder.
8. **Rank tasks.** On the Rank Tasks page, choose a survey (or all surveys) and one of the six ranking
   algorithms. The survey's answers are ranked into its number of classes, and each compared task's
   `ranked_score` is updated with its difficulty class.

### 7.2 Participant

1. Open the landing page and choose to start a survey.
2. Enter the access code and the registered email address. The code must exist and the email must
   match the participant it was issued to.
3. On first validation, the system draws the configured number of random, distinct task pairs from
   the survey's task sets and stores them. Later validations return the same stored pairs.
4. For each pair, the two tasks (description and solution code) are shown side by side and the
   participant clicks the harder one. Each answer is saved immediately and increments the
   participation's progress counter.

```mermaid
sequenceDiagram
    actor P as Participant
    participant FE as Frontend
    participant API as NestJS API
    participant DB as MongoDB
    P->>FE: access code + email
    FE->>API: POST /surveys/validate
    API->>DB: find participation, check email
    alt first visit
        API->>DB: create N random distinct pairs
    end
    API-->>FE: pairs with both tasks' description and solution
    loop each unanswered pair
        P->>FE: click harder task
        FE->>API: POST /surveys/update-difficulty
        API->>DB: set difficult_task_id, status = answered pairs
    end
```

## 8. Pairwise Comparison and Ranking

### 8.1 Input

Every answered `surveyResponses` row gives one comparison
`(task_1_id, task_2_id, difficult_task_id)`. The task chosen as harder is treated as the "winner" of
the comparison, so a higher score means a *more difficult* task. Unanswered pairs are ignored.

### 8.2 Algorithms

All six scripts produce a score per task (higher = harder) and then assign classes with the same
procedure (Section 8.3). Only the order of the scores matters for the classes.

| Algorithm | How the score is computed (as implemented) |
|---|---|
| **Bradley–Terry** [1], [8] | Regularised maximum-likelihood strengths found with the standard MM iteration: `s_i = (W_i + 1) / (Σ_j n_ij / (s_i + s_j) + 2 / (s_i + 1))`, where `W_i` is the number of times task *i* was chosen as harder and `n_ij` the number of comparisons between *i* and *j*. The `+1` and `2/(s_i+1)` terms are one virtual win and one virtual loss against a reference task of strength 1, so that every score is finite. (The earlier code used a fixed-step update that did not reach the maximum-likelihood fit; replaced in the open-source copy.) |
| **Elo** [5] | Every task starts at 1000. Comparisons are processed once, in order, with the standard logistic expected score (scale 400) and K-factor 32. |
| **Glicko** [6] | Every task starts at rating 1500 with rating deviation 350. Each comparison updates rating and deviation with the Glicko formulas, so tasks with few comparisons move more. |
| **TrueSkill** [7] | Each task has a mean μ = 25 and uncertainty σ ≈ 8.33 (β ≈ 4.17, dynamics τ = 0.083). After all updates the conservative estimate μ − 3σ is used as the score. The implementation is a simplified, logistic two-player approximation written in NumPy, not the `trueskill` package. |
| **Bayesian** | Wins and appearances are counted with a Beta(1, 1) prior, and the score is the lower bound of the 95 % Wilson score interval of the win proportion, which penalises tasks with few comparisons. |
| **Win rate** | Share of a task's comparisons in which it was chosen as harder. A simple baseline (the earlier code divided by the total number of wins instead, which favoured tasks that appeared more often; fixed in the open-source copy). |

Elo, Glicko and TrueSkill are sequential, so their result depends on the order in which comparisons
are read from the database.

### 8.3 Assigning difficulty classes

With *n* ranked tasks and *k* classes, the tasks are sorted by score and the task at rank *i*
(0 = lowest score) gets class `floor(i · k / n)`. Class 0 is the easiest class; with *k* = 3 the
classes correspond to Easy, Medium and Hard, matching the scale used for `initial_score`. Every class
receives either `floor(n/k)` or `ceil(n/k)` tasks, also when several tasks have the same score (ties
are broken by task id, so results are repeatable).

In the earlier code the class was found by comparing each score with percentile thresholds taken at
sorted index `int((r+1)/k · n)`. That index was one position too high, and because thresholds are
values rather than positions, tied scores all fell into the same class and some classes could stay
empty. The open-source copy replaces this with the rank-based split above in all six scripts.

The number of classes is passed to the script as its first argument. When a survey is chosen, its
own `classes` value is used; when all surveys are ranked together, the server default
(`DEFAULT_CLASSES`, 3) is used.

## 9. Testing and Results

### 9.1 Test plan

The original report contained a preliminary test plan of eleven test cases, all recorded as *Pass*.
The cases that still apply to the current scope are listed below, with problem → task naming.
These results are taken from the original report; they have not been re-run for this document.

| ID | Test case (original) | Status in current scope |
|---|---|---|
| T1 | Participant details are parsed properly | Applies (input is now CSV rather than the JSON file named in the original) |
| T2 | Tasks are uploaded correctly from CSV | Applies |
| T3 | Task pairs are generated according to the survey configuration | Applies; configuration now includes pairs per participant |
| T4 | Participant responses are recorded accurately | Applies |
| T5 | Difficulty scores are calculated correctly | Applies, now per selected algorithm |
| T6 | Survey results are displayed correctly | Applies (statistics view and Excel report) |
| T7 | Surveys are created and stored | Applies |
| T8 | Authentication and authorization | Applies to administrators; participants use access code + email, not credentials |
| T9 | Survey access codes are validated | Applies |
| T10 | Ranking from survey data updates the database | Applies |
| T11 | ML model classifies a new problem | **Removed** (feature dropped) |

No automated test suite is included in the repository; the open-source copy was checked with scripted API tests and manual browser tests of the full survey flow.

### 9.2 Survey results

The original report does not present quantitative survey or classification results. It only states
that the client provided around 43 problems for the original study and that model accuracy was not a
focus. Consequently, no results are reproduced here. Results from surveys run with COMPART (for
example the exported Excel reports and the ranked difficulty classes) are **to be added by the
author** if they are to be published; any such data must exclude participant names and emails.

## 10. Deployment

The original report described a manual local setup of three services (NestJS backend, FastAPI
classifier server, React frontend). The FastAPI service is no longer needed.

The open-source copy adds a Docker Compose setup (`docker-compose.yml`) with:

- **MongoDB 7** configured as a one-node replica set (required by Prisma for MongoDB), with its data
  in a named volume;
- the **backend** (NestJS + Python 3 with NumPy for the ranking scripts), which creates the database
  indexes on start;
- the **frontend** built with Vite and served by **nginx**, which also forwards `/api` requests to the
  backend.

`docker compose up` then serves the app on port 8080 and the API documentation on port 3000
(`/docs`). On first start an administrator account is created from `ADMIN_EMAIL` and
`ADMIN_PASSWORD`; more administrators can be added from the API or with the `create-admin` command.
Sample `samples/tasks.csv` and `samples/participants.csv` files are provided for trying the CSV
uploads.

For a manual setup: install the backend and frontend dependencies, install the Python requirements in
`backend/ranking/requirements.txt`, point `DATABASE_URL` at a MongoDB replica set, and start the
backend and the Vite frontend. Both paths are described step by step in the repository README.

### 10.1 Configuration

All settings are environment variables with defaults; the README lists them all. The ones that
change the method are:

| Variable | Default | Effect |
|---|---|---|
| `NUMBER_OF_PAIRS` | 20 | Default number of pairs per participant in the survey form (1–1000; never more than the tasks can form). |
| `DEFAULT_CLASSES` | 3 | Default number of difficulty classes (2–10). |
| `DEFAULT_RANKING_ALGORITHM` | Bradley–Terry | Algorithm preselected on the Rank Tasks page and used when none is given. |
| `UPLOAD_MAX_MB`, `CSV_MAX_ROWS` | 5, 10000 | Largest accepted CSV upload (MB) and most rows per file. |
| `EMAIL_*` | off | SMTP server for invitations and reminders; without it, access codes are shared by hand. |
| `APP_URL` / `SURVEY_BASE_URL` | – | Address used for the survey link in invitation and reminder emails. |

The administrator's survey form reads its defaults and limits from the backend (`GET /config`), so
changing a default only needs a backend restart. The other settings cover the database, login token
secrets and lifetimes, the first administrator, network binding (`HOST`, `PORT`, `CORS_ORIGIN`) and
the Python interpreter used for ranking.

## 11. Limitations and Future Work

### 11.1 Removed features that may return

- **Code feature extraction and ML classification.** The original system extracted ten code features
  and trained a Random Forest (with SMOTE) on the ranked labels so that new problems could be
  classified without a survey. This is not part of COMPART. A future version could reintroduce it as
  a separate service that consumes the ranked tasks.
- **Public difficulty check.** The "Check Difficulty" page for end users depended on the classifier and
  was removed with it.

### 11.2 Known limitations of the current implementation

- **Participants are not selected per survey.** A new survey includes every registered participant;
  people registered later can be added to it, but not removed.
- **Random pairs.** Pairs are drawn uniformly at random without repetition per participant; the
  "optimized pairs" described in the original report (fewer redundant comparisons across participants)
  are not implemented.
- **Only compared tasks are ranked.** Tasks that never appeared in an answered pair keep their previous
  `ranked_score`.
- **Win rate baseline** ignores how strong the opponents were, and tasks with few comparisons get
  extreme scores.
- **Order dependence** of the sequential algorithms (Elo, Glicko, TrueSkill).
- **Single administrator role.** All administrators have the same rights; the role-based access control
  described in the original report is not implemented as separate roles. Administrator endpoints
  require login (in the earlier code several of them did not).

The open-source copy fixed several problems of the earlier code: ranking pooled the answers of all
surveys and ignored the survey's number of classes, the manual task form sent the difficulty in a
format the API rejected, invitation emails were disabled, a survey could ask for more pairs than the
tasks allow (which made the participant page hang), and answering a pair twice was counted twice.

### 11.3 Future work

- Rank per task set, and show how the classes of different algorithms agree.
- Allow selecting participants per survey.
- Adaptive or balanced pair selection to reduce redundant comparisons.
- Compare the six algorithms on the same data and against the initial difficulty labels.
- Generalise the tool to pairwise surveys beyond programming tasks (educational assessment, product
  comparison, research studies), as proposed in the original report.
- Reintroduce difficulty prediction from code features as an optional module.

## 12. Conclusion

COMPART keeps the core idea of the original SurveyClass project: collecting pairwise difficulty
judgements from people and turning them into difficulty classes for programming tasks. The machine
learning half of the original system has been removed, and the survey half has been extended with
configurable surveys, a choice of six ranking algorithms, survey statistics, reminders and Excel
reports. The open-source release adds containerised deployment, per-survey ranking with the survey's
own number of classes, an even class-assignment step, configurable defaults and stricter access
control. The remaining limitations, mainly random pair selection and the single administrator role,
are listed above as the next steps.

## 13. References

[1] Real Statistics Using Excel. (n.d.). *Bradley-Terry Model for Paired Comparisons.*
https://real-statistics.com/reliability/bradley-terry-model/

[2] Chawla, N. V., Bowyer, K. W., Hall, L. O., & Kegelmeyer, W. P. (2002). SMOTE: Synthetic Minority
Over-sampling Technique. *Journal of Artificial Intelligence Research*, 16, 321–357. (Cited for the
removed ML module.)

[3] Breiman, L. (2001). Random Forests. *Machine Learning*, 45(1), 5–32. (Cited for the removed ML module.)

[4] Pedregosa, F., et al. (2011). Scikit-learn: Machine Learning in Python. *Journal of Machine Learning
Research*, 12, 2825–2830. (Cited for the removed ML module.)

[5] Elo, A. E. (1978). *The Rating of Chessplayers, Past and Present.* Arco.

[6] Glickman, M. E. (1999). Parameter estimation in large dynamic paired comparison experiments.
*Journal of the Royal Statistical Society: Series C*, 48(3), 377–394.

[7] Herbrich, R., Minka, T., & Graepel, T. (2007). TrueSkill: A Bayesian skill rating system.
*Advances in Neural Information Processing Systems 19*, 569–576.

[8] Hunter, D. R. (2004). MM algorithms for generalized Bradley–Terry models. *The Annals of
Statistics*, 32(1), 384–406.

---

## Appendix A: Changes from the Original Report

| Original (SurveyClass, Jan 2025) | Current (COMPART) | Reason / notes |
|---|---|---|
| Name "SurveyClass" | "COMPART" | Not stated |
| "Problems", "problem sets" (and "criteria" in later code history) | "Tasks", "task sets" | Not stated |
| Two-part system: survey platform + ML classifier | Survey platform + ranking only | Not stated |
| Ten extracted code features per problem (e.g. cyclomatic complexity, loop nesting) | Removed; no feature fields in the schema | Not stated |
| Random Forest classifier with SMOTE; Train Model / Evaluate Model in Advance Options | Removed; the page is now "Rank Tasks" and only runs ranking | Not stated |
| FastAPI classifier server | Removed | Follows from removal of the classifier |
| "Check Difficulty" page for end users; End User actor | Removed | Follows from removal of the classifier |
| Bradley–Terry only | Six algorithms selectable by the admin | Listed as future work in the original report |
| Fixed 20 comparisons per participant | Configurable pairs per participant (default 20) | Listed as future work in the original report |
| Fixed 3 classes (Easy/Medium/Hard) | Configurable class count per survey (default 3), used when ranking that survey | Listed as future work in the original report |
| "Optimized pairs" to reduce redundant comparisons | Random distinct pairs per participant | Not stated |
| Problem `score` field | `initial_score` and `ranked_score` | Not stated |
| Participant: name, email, location | Adds designation and institution | Not stated |
| Invitation emails sent on survey creation | Sent on creation when SMTP is configured; otherwise access codes are shared from the survey page | Open-source copy |
| Survey stats and reminders | Kept (stats shown as pie chart) | — |
| — | Excel report of pairwise results | New |
| — | Rank-based class split in all ranking scripts | Bug fix (open-source copy) |
| — | Ranking per survey with the survey's class count | Bug fix (open-source copy) |
| — | Server-wide defaults from environment variables (Section 10.1) | Open-source copy |
| — | Login required on admin endpoints | Security fix (open-source copy) |
| — | Pair count validated at survey creation | Bug fix (open-source copy) |
| Manual local setup of three services | Docker Compose (MongoDB replica set, backend, nginx frontend); first admin from environment variables; sample CSVs | Open-source copy |
| Ranking scripts receive data as a command-line argument | Scripts in `backend/ranking/`, data via standard input | Open-source copy; reason not stated |
| Use case, CRC, class card and pipe-and-filter chapters | Condensed into Sections 5–7 | Report trimmed to current scope |
| Test plan T1–T11 | T1–T10 kept, T11 removed | T11 tested the removed ML model |
