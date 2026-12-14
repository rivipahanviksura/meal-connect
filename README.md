# MealConnect

### Connecting surplus food with communities that need it

MealConnect is a web-based application designed to support the
coordination of surplus food donations between donor organizations
and recipient organizations.

The project aims to make food donation workflows easier to manage
while supporting organization verification, donation management,
and access control.

> **Project status:** MealConnect is an MVP under active development
> by Team Apex. Features and workflows may change as development and
> testing continue.

---

## The Problem

Usable surplus food can go to waste while communities and
organizations continue to face food shortages. Coordinating
donations through informal communication can make it difficult to
manage availability, verify participating organizations, and track
donation activities.

MealConnect aims to provide a more structured digital platform for
these interactions.

## Project Goals

- Help donor organizations manage surplus food donations.
- Support recipient organizations in discovering available donations.
- Provide an organization onboarding and verification workflow.
- Improve visibility and coordination throughout the donation process.
- Apply software engineering practices through collaborative
  development and testing.

## Features and Workflows

The MVP includes or is being developed around the following areas:

- **Authentication and access control** — user registration, login,
  and access checks for protected functionality.
- **Organization onboarding** — organization applications and
  supporting document submission.
- **Admin verification** — review of organization applications and
  verification documents.
- **Donation management** — creation, viewing, editing, and
  cancellation of donations.
- **Food safety information** — location-based food safety
  information through the API.
- **Frontend application** — an Angular interface for interacting
  with the platform.

Feature availability may differ between branches, and some workflows
are still being developed or reviewed.

## Technology Stack

| Area | Technologies |
| --- | --- |
| Frontend | Angular, TypeScript, HTML, CSS |
| Backend | Python, FastAPI |
| Database | PostgreSQL, SQLAlchemy |
| Migrations | Alembic |
| Authentication | JWT, Argon2 |
| Testing | Pytest, Vitest |
| Collaboration | Git, GitHub, Jira, Agile Scrum |

## Repository Structure

```text
meal-connect/
├── backend/             # FastAPI application, migrations and tests
├── frontend/            # Angular application
├── database/            # Database-related resources
└── docs/                # Project documentation and requirements
```

## Getting Started

### Prerequisites

- Python and `pip`
- Node.js and npm
- PostgreSQL
- Git

Check the dependency files for the versions supported by the branch
you are using.

### 1. Clone the repository

```bash
git clone https://github.com/rivipahanviksura/meal-connect.git
cd meal-connect
```

For the active development version:

```bash
git checkout develop
```

### 2. Configure the backend

Create and activate a virtual environment.

**Windows PowerShell:**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

Install the backend dependencies:

```bash
python -m pip install -r backend/requirements.txt
```

Copy the example environment file:

**Windows PowerShell:**

```powershell
Copy-Item backend/.env.example backend/.env
```

**macOS / Linux:**

```bash
cp backend/.env.example backend/.env
```

Create a local PostgreSQL database and update `backend/.env` with
your database connection details and a locally generated secret key.
See `backend/.env.example` for the required configuration.

Do not commit your `.env` file or credentials.

### 3. Apply database migrations

From the `backend` directory:

```bash
cd backend
python -m alembic upgrade head
```

### 4. Start the backend

From the `backend` directory:

```bash
python -m uvicorn app.main:app --reload
```

The API will be available at:

- API documentation: http://127.0.0.1:8000/docs
- Health endpoint: http://127.0.0.1:8000/api/v1/health

### 5. Start the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm start
```

Open http://localhost:4200 in your browser.

## Testing

### Backend

From the `backend` directory:

```bash
python -m pytest -q
```

### Frontend

From the `frontend` directory:

```bash
npm test
```

## API Documentation

The backend exposes versioned API routes under `/api/v1`.

When the backend is running, use the interactive Swagger UI at
http://127.0.0.1:8000/docs to explore the available endpoints and
their request and response schemas.

## Development Workflow

MealConnect is developed collaboratively using an Agile workflow.

- Work is organized and tracked using Jira.
- Changes are developed on feature branches.
- Pull requests are used for code review and integration.
- Automated tests support ongoing quality assurance.
- The `develop` branch is used for ongoing integration.

## Team

MealConnect is a collaborative project developed by **Team Apex**.

## Project Status

MealConnect is an ongoing MVP. Implementation details, functionality,
and setup instructions may evolve as the team continues development.