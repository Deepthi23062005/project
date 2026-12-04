# VV Login

VV Login is a login, signup, and profile dashboard app with a React frontend and a separate Express/MongoDB API.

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
