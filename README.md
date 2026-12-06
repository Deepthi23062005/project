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
   BACKEND_URL=http://localhost:3000
   INITIAL_ADMIN_EMAIL=
   INITIAL_ADMIN_PASSWORD=
   ```

   Keep the `.env` file private. The backend reads `backend/.env` first, then the root `.env`.

3. Start the API and frontend in separate terminals, both from the project root:

   ```sh
   bun run dev:backend
   ```

   ```sh
   bun run dev:frontend
   ```

4. Open the Vite URL shown in the frontend terminal (normally `http://localhost:5173`). The frontend proxies `/api` requests to `BACKEND_URL`; the backend allows credentialed requests only from `FRONTEND_URL`.

## Available commands

- `bun run dev:backend` — start the API in watch mode
- `bun run dev:frontend` — start the Vite development server
- `bun run typecheck` — type-check both workspaces
- `bun run build` — type-check and build the frontend
- `bun run --filter @vv-login/backend start` — start the API without watch mode

For production, build the frontend and serve its `frontend/dist` files from a static host or reverse proxy `/api` requests to the backend.

## RepairLoop roles and initial admin

New signups are always citizens. To securely bootstrap an administrator, set `INITIAL_ADMIN_EMAIL` and a `INITIAL_ADMIN_PASSWORD` of at least 12 characters before starting the backend. The initial setup creates or promotes that account once. Remove these variables after bootstrap. Only an authenticated administrator can change other users' roles.

## Photograph storage

Complaint and repair photographs are validated as JPEG, PNG, or WebP and stored locally under `backend/uploads/` during development. This directory is excluded from Git so user-uploaded photographs are not accidentally committed. Production deployments should replace local disk storage with object storage such as S3 or Azure Blob Storage and persist public URLs in the complaint records.
