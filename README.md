# RepairLoop

RepairLoop is a community infrastructure reporting, maintenance, verification, and accountability app built on the existing React/Express/MongoDB login project.

## Project layout

```text
vv-login/
├── backend/              # Express API, MongoDB model, and authentication routes
│   ├── models/
│   ├── routes/
│   └── server.ts
├── frontend/             # React + TypeScript app built with Vite
│   └── src/
├── shared/               # API types shared by the frontend and backend
├── .env                  # Local backend configuration (not committed)
└── package.json          # Bun workspace commands
```

## Requirements

- [Bun](https://bun.sh/)
- A MongoDB Atlas connection string (or another MongoDB URI)

## Setup

1. Install the workspace dependencies from the project root:

   ```sh
   bun install
   ```

2. Set up the backend environment. Copy `.env.example` to `.env` in the project root (or `backend/.env`) and set:

   ```dotenv
   MONGODB_URI=your-mongodb-connection-string
   PORT=3000
   SESSION_SECRET=use-a-random-secret-at-least-32-characters-long
   FRONTEND_URL=http://localhost:5173
   CORS_ALLOWED_ORIGINS=
   CORS_ALLOW_LOCALHOST=false
   BACKEND_URL=http://localhost:3000
   INITIAL_ADMIN_EMAIL=
   INITIAL_ADMIN_PASSWORD=
   DEMO_OFFICER_EMAIL=
   DEMO_OFFICER_PASSWORD=
   DEMO_OFFICER_DEPARTMENT_ID=
   DEMO_OFFICER_JURISDICTION=
   ```

   Keep the `.env` file private. The backend reads `backend/.env` first, then the root `.env`.

3. Start the API and frontend in separate terminals, both from the project root:

   ```sh
   bun run dev:backend
   ```

   ```sh
   bun run dev:frontend
   ```

4. Open the Vite URL shown in the frontend terminal (normally `http://localhost:5173`; Vite can increment to ports 5174 or 5175 if needed). The Vite proxy reads `BACKEND_URL` from `backend/.env` first, then the project-root `.env`, and defaults to `http://localhost:3000`, matching the backend's default `PORT`.

In development, the backend allows credentialed requests from `localhost` and `127.0.0.1` on ports 5173, 5174, and 5175. The Dockerfile runs with `NODE_ENV=production`; if you use that image for local development, set `CORS_ALLOW_LOCALHOST=true` in its runtime environment to opt in to those same six exact origins. Do not set that option in production. For production deployments, configure `FRONTEND_URL` and/or comma-separated `CORS_ALLOWED_ORIGINS` with the exact deployed frontend origins. Wildcard origins are not used.

## Available commands

- `bun run dev:backend` — start the API in watch mode
- `bun run dev:frontend` — start the Vite development server
- `bun run typecheck` — type-check both workspaces
- `bun run build` — type-check and build the frontend
- `bun run --filter @vv-login/backend start` — start the API without watch mode

For production, build the frontend and serve its `frontend/dist` files from a static host or reverse proxy `/api` requests to the backend.

## RepairLoop roles and initial admin

New signups are always citizens. To securely bootstrap an administrator, set `INITIAL_ADMIN_EMAIL` and a `INITIAL_ADMIN_PASSWORD` of at least 12 characters before starting the backend. The initial setup creates or promotes that account once. Remove these variables after bootstrap. Only an authenticated administrator can change other users' roles.

Department officers are a separate role. They cannot register through public signup; an authenticated administrator provisions them in **Users → Create department officer** and links them to an active department whose jurisdiction has been independently verified. Administrators can later change the officer's department/jurisdiction or deactivate access. Officers must use the **Officer Login** option. Their complaint list, statistics, notifications, and write operations are restricted on the backend to their active department, configured jurisdiction, and any individual officer assignment. Existing citizen and maintenance-worker accounts and routes remain supported.

### Optional local DEMO officer

The backend can create one clearly labelled `DEMO` officer for a faculty presentation, but only when explicitly configured outside production. First sign in as an administrator, create a non-demonstration department with real jurisdiction data, and use **Verify jurisdiction** with an official source reference. Find that department record's MongoDB `_id`, then set all four `DEMO_OFFICER_*` variables in the local backend environment:

```dotenv
DEMO_OFFICER_EMAIL=demo-officer@example.test
DEMO_OFFICER_PASSWORD=<unique random password of at least 16 characters>
DEMO_OFFICER_DEPARTMENT_ID=<verified department MongoDB ObjectId>
DEMO_OFFICER_JURISDICTION=<exact configured city/taluk or district>
```

Restart the backend to provision the `DEMO Department Officer` account. The password is never hard-coded or logged. The seed validates the department, refuses to promote or overwrite an incompatible account, and is disabled when `NODE_ENV=production`. Keep the credentials private and unset all four variables after the local demonstration. Demo accounts are marked in administrator tools and are not represented as government officials.

## Photograph storage

Complaint and repair photographs are validated as JPEG, PNG, or WebP and stored locally under `backend/uploads/` during development. This directory is excluded from Git so user-uploaded photographs are not accidentally committed. Production deployments should replace local disk storage with object storage such as S3 or Azure Blob Storage and persist public URLs in the complaint records.

## Smart department routing

All signed-in users can browse **Government Departments**. Administrators can create and manage records there, with service categories for waste, electrical/streetlight, roads, water, drainage/sewerage, public health/sanitation, and parks/horticulture. Existing complaint categories such as `Water Leakage` and `Streetlight` map to those service categories for routing. Records are not seeded with assumed authorities, contacts, websites, or jurisdictions. Administrators can explicitly label sample entries as demonstration data; those entries are marked in the directory and cannot have contact details verified.

Recommendations are only returned when both the category and a configured city/taluk or district match the complaint location. A recommendation is saved with the complaint separately from an internal administrator assignment. Website and contact details are hidden from citizens until an administrator records verification evidence (such as an official directory URL or document reference); editing a record resets verification and its evidence. The authority name and jurisdiction remain directory information and are not represented as independently verified.

Citizens see the recommendation and its reason while reporting and in **My complaints**. Administrators may separately assign a complaint internally and record a department response only if one was actually received. RepairLoop does not integrate with government submission systems, so an internal assignment or a suggestion is never shown as an official submission.

Department APIs (all require the existing signed-in session):

- `GET /api/departments` — active directory records; administrators can also see inactive records and unverified contact details.
- `GET /api/departments/recommendation?category=...&location=...` — category and jurisdiction matches for a citizen or administrator.
- `POST /api/departments` and `PATCH /api/departments/:id` — administrator-only directory management.
- `POST /api/departments/:id/verify-contact` — administrator-only contact verification; requires source evidence, for example `{"evidence":"Official directory: https://..."}`.
- `POST /api/departments/:id/verify-jurisdiction` — administrator-only jurisdiction verification, recorded separately from contact verification.
- `PATCH /api/complaints/:id/department` — administrator-only internal assignment (or clear with `{"departmentId":null}`).
- `PATCH /api/complaints/:id/officer-assignment` — administrator-only assignment to an active officer whose department and jurisdiction match (or clear with `{"officerId":null}`).
- `PATCH /api/complaints/:id/department-response` — administrator-only response tracking for a response actually received.

To try it, sign in as an administrator, add a department with a category used by a complaint, and configure its real jurisdiction. Add contact details only when known, then use **Verify contact details** after checking them. As a citizen, report the category and a location containing the configured city/taluk or district to see the suggestion. An unconfigured or non-matching location intentionally produces no suggestion.

### Officer response workflow

1. As an administrator, add a real, non-demonstration department and verify its jurisdiction using an official source. Contact verification is separate and is not required for officer provisioning.
2. Create an officer account from the **Users** page, select that verified department and either its city/taluk or district jurisdiction, and securely share the password. To use the optional local demo seed instead, follow the instructions above.
3. Assign a complaint internally to the verified department, then assign an authorized officer, or leave it unassigned to the officer and let them claim it while acknowledging.
4. Sign in through **Officer Login**. The officer dashboard shows only authorized complaints. Acknowledge, respond, record progress, and upload before/after evidence when requesting citizen verification.
5. Sign back in as the citizen to read the backend-recorded responses and status history, view evidence, then confirm the repair or reopen it with a reason.

The current app uses its existing HMAC-signed `vv_session` HttpOnly cookie authentication (not JWT). Officer APIs reuse that authentication and enforce roles and department scope server-side. RepairLoop records internal assignments and responses; it does not forward complaints to government systems.

Officer API routes include:

- `GET /api/officers`, `POST /api/officers`, `PATCH /api/officers/:id/assignment`, and `PATCH /api/officers/:id/active` — administrator-only account management.
- `GET /api/officer/dashboard`, `GET /api/complaints`, and `GET /api/notifications` — officer-scoped dashboard data.
- `POST /api/complaints/:id/officer/acknowledge`, `POST /api/complaints/:id/officer/responses`, and `PATCH /api/complaints/:id/officer/progress` — acknowledge, respond, update repair progress, and upload evidence.
- `POST /api/complaints/:id/verify` — citizen-only confirmation or reopening of a repair awaiting verification.
