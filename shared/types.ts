// ------------------------------------------------------------
// shared/types.ts
// API types shared by the backend and React frontend.
// Sharing them means the server and browser always agree on
// what the data looks like - TypeScript warns us if they don't.
// ------------------------------------------------------------

// The user info we send to the browser (never includes the password!)
export interface PublicUser {
  id: string;
  name: string;
  email: string;
  dept: string;
  isAdmin: boolean;
}

// What the browser sends to POST /api/signup
export interface SignupBody {
  name: string;
  email: string;
   dept: string;
  password: string;
}

// What the browser sends to POST /api/login
export interface LoginBody {
  email: string;
  password: string;
}

export interface ProfileUpdateBody {
  name: string;
  email: string;
  dept: string;
}

// API replies include a message and may include a user or user list
export interface ApiResponse {
  message: string;
  user?: PublicUser; // "?" means this field is optional
  users?: PublicUser[];
}
