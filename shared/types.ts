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
  role: "citizen" | "worker" | "admin";
  isAdmin?: boolean;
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

export interface DashboardAnalytics {
  summary: {
    total: number;
    resolved: number;
    pending: number;
    inProgress: number;
    overdue: number;
    resolutionPercentage: number;
  };
  statusBreakdown: Array<{ status: string; count: number }>;
  monthly: Array<{ month: string; reported: number; resolved: number }>;
  categoryBreakdown: Array<{ category: string; count: number }>;
  resolutionByCategory: Array<{ category: string; averageDays: number; count: number }>;
  recurringTrend: Array<{ month: string; count: number }>;
}

// API replies include a message and may include a user or user list
export interface ApiResponse {
  message: string;
  user?: PublicUser; // "?" means this field is optional
  users?: PublicUser[];
  asset?: any;
  assets?: any[];
  complaint?: any;
  complaints?: any[];
  possibleDuplicates?: any[];
  recurring?: any[];
  summary?: any;
  notifications?: any[];
  impact?: any;
  dashboard?: DashboardAnalytics;
  heatmap?: {
    zones: Array<{
      key: string;
      latitude: number;
      longitude: number;
      count: number;
      highPriorityCount: number;
      unresolvedCount: number;
      repeated: boolean;
      complaints: Array<{
        id: string;
        title: string;
        category: string;
        location: string;
        status: string;
        priority: string;
        createdAt: string;
      }>;
    }>;
    categories: string[];
    statuses: string[];
    unpositionedCount: number;
    positionedCount: number;
  };
}
