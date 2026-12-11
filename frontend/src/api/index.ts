import type {
  AIPreviewResponse,
  AnalyticsSummary,
  Assignment,
  Issue,
  IssueCategory,
  IssueComment,
  IssueConfirmationResponse,
  IssueListResponse,
  IssuePriority,
  IssueStatus,
  NotificationItem,
  NotificationListResponse,
  PlaceSearchItem,
  ReverseGeocodeItem,
  TokenResponse,
  User,
  UserRole,
} from "../types";
import { apiClient } from "./client";

export const authApi = {
  register: async (payload: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
  }): Promise<TokenResponse> => {
    const { data } = await apiClient.post<TokenResponse>("/auth/register", payload);
    return data;
  },

  login: async (payload: { email: string; password: string }): Promise<TokenResponse> => {
    const { data } = await apiClient.post<TokenResponse>("/auth/login", payload);
    return data;
  },

  me: async (): Promise<User> => {
    const { data } = await apiClient.get<User>("/auth/me");
    return data;
  },

  listWorkers: async (): Promise<User[]> => {
    const { data } = await apiClient.get<User[]>("/auth/workers");
    return data;
  },

  createUser: async (payload: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
    role: UserRole;
  }): Promise<User> => {
    const { data } = await apiClient.post<User>("/auth/users", payload);
    return data;
  },
};

export interface IssueQueryParams {
  status?: IssueStatus;
  category?: IssueCategory;
  priority?: IssuePriority;
  ward?: string;
  q?: string;
  mine?: boolean;
  lat?: number;
  lon?: number;
  radius_m?: number;
  limit?: number;
  offset?: number;
}

export const issuesApi = {
  list: async (params: IssueQueryParams = {}): Promise<IssueListResponse> => {
    const { data } = await apiClient.get<IssueListResponse>("/issues", { params });
    return data;
  },

  getById: async (id: string): Promise<Issue> => {
    const { data } = await apiClient.get<Issue>(`/issues/${id}`);
    return data;
  },

  create: async (formData: FormData): Promise<Issue> => {
    const { data } = await apiClient.post<Issue>("/issues", formData);
    return data;
  },

  triage: async (
    id: string,
    payload: {
      category?: IssueCategory;
      priority?: IssuePriority;
      status?: IssueStatus;
      duplicate_of_id?: string | null;
      comment?: string;
    }
  ): Promise<Issue> => {
    const { data } = await apiClient.patch<Issue>(`/issues/${id}/triage`, payload);
    return data;
  },

  toggleConfirm: async (id: string): Promise<IssueConfirmationResponse> => {
    const { data } = await apiClient.post<IssueConfirmationResponse>(`/issues/${id}/confirm`);
    return data;
  },

  addComment: async (id: string, body: string): Promise<IssueComment> => {
    const { data } = await apiClient.post<IssueComment>(`/issues/${id}/comments`, { body });
    return data;
  },
};

export const assignmentsApi = {
  assign: async (payload: {
    issue_id: string;
    worker_id: string;
    notes?: string;
  }): Promise<Assignment> => {
    const { data } = await apiClient.post<Assignment>("/assignments", payload);
    return data;
  },

  mine: async (activeOnly = true): Promise<Assignment[]> => {
    const { data } = await apiClient.get<Assignment[]>("/assignments/mine", {
      params: { active_only: activeOnly },
    });
    return data;
  },

  updateStatus: async (assignmentId: string, formData: FormData): Promise<Assignment> => {
    const { data } = await apiClient.patch<Assignment>(
      `/assignments/${assignmentId}/status`,
      formData
    );
    return data;
  },
};

export const notificationsApi = {
  list: async (unreadOnly = false): Promise<NotificationListResponse> => {
    const { data } = await apiClient.get<NotificationListResponse>("/notifications", {
      params: { unread_only: unreadOnly },
    });
    return data;
  },

  markRead: async (id: string): Promise<NotificationItem> => {
    const { data } = await apiClient.patch<NotificationItem>(`/notifications/${id}/read`);
    return data;
  },

  markAllRead: async (): Promise<{ marked_read: number }> => {
    const { data } = await apiClient.post<{ marked_read: number }>("/notifications/read-all");
    return data;
  },
};

export const analyticsApi = {
  summary: async (): Promise<AnalyticsSummary> => {
    const { data } = await apiClient.get<AnalyticsSummary>("/analytics/summary");
    return data;
  },
};

export const aiApi = {
  analyzePreview: async (formData: FormData): Promise<AIPreviewResponse> => {
    const { data } = await apiClient.post<AIPreviewResponse>("/ai/analyze-preview", formData);
    return data;
  },
};

export const geoApi = {
  search: async (q: string, limit = 6): Promise<PlaceSearchItem[]> => {
    const { data } = await apiClient.get<PlaceSearchItem[]>("/geo/search", {
      params: { q, limit },
    });
    return data;
  },

  reverse: async (lat: number, lon: number): Promise<ReverseGeocodeItem | null> => {
    const { data } = await apiClient.get<ReverseGeocodeItem | null>("/geo/reverse", {
      params: { lat, lon },
    });
    return data;
  },
};
