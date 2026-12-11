export type UserRole = "citizen" | "admin" | "field_worker";

export type IssueCategory =
  | "pothole"
  | "garbage_dump"
  | "broken_streetlight"
  | "water_leak"
  | "damaged_sign"
  | "drainage_blockage"
  | "other";

export type IssueStatus =
  | "reported"
  | "triaged"
  | "duplicate"
  | "assigned"
  | "in_progress"
  | "resolved"
  | "rejected";

export type IssuePriority = "low" | "medium" | "high" | "critical";

export type MediaType = "report_original" | "ai_annotated" | "resolution_proof";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone: string | null;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface IssueMedia {
  id: string;
  media_type: MediaType;
  file_path: string;
  mime_type: string;
  file_size_bytes: number;
  created_at: string;
}

export interface StatusHistoryItem {
  id: string;
  changed_by_id: string;
  from_status: IssueStatus | null;
  to_status: IssueStatus;
  comment: string | null;
  created_at: string;
}

export interface IssueComment {
  id: string;
  issue_id: string;
  author_id: string;
  author_name: string;
  author_role: UserRole;
  body: string;
  created_at: string;
}

export interface IssueConfirmationResponse {
  issue_id: string;
  confirmations_count: number;
  confirmed_by_me: boolean;
  severity_score: number;
  priority: IssuePriority;
}

export interface Issue {
  id: string;
  reporter_id: string;
  duplicate_of_id: string | null;
  title: string;
  description: string;
  category: IssueCategory;
  status: IssueStatus;
  priority: IssuePriority;
  severity_score: number;
  ai_confidence: number | null;
  ai_detections: Record<string, unknown> | null;
  latitude: number;
  longitude: number;
  address: string | null;
  ward: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  confirmations_count: number;
  confirmed_by_me: boolean;
  media: IssueMedia[];
  status_history: StatusHistoryItem[];
  comments: IssueComment[];
}

export interface IssueListResponse {
  items: Issue[];
  total: number;
  limit: number;
  offset: number;
}

export interface IssueBrief {
  id: string;
  title: string;
  description: string;
  category: IssueCategory;
  status: IssueStatus;
  priority: IssuePriority;
  severity_score: number;
  latitude: number;
  longitude: number;
  address: string | null;
  ward: string | null;
  created_at: string;
  media: IssueMedia[];
}

export interface Assignment {
  id: string;
  issue_id: string;
  worker_id: string;
  assigned_by_id: string;
  notes: string | null;
  resolution_notes: string | null;
  is_active: boolean;
  assigned_at: string;
  started_at: string | null;
  completed_at: string | null;
  issue: IssueBrief | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  issue_id: string | null;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  unread_count: number;
}

export interface AnalyticsSummary {
  total_issues: number;
  open_issues: number;
  resolved_issues: number;
  duplicate_issues: number;
  avg_severity_score: number;
  avg_resolution_hours: number | null;
  by_status: { status: string; count: number }[];
  by_category: { category: string; count: number }[];
  by_priority: { priority: string; count: number }[];
}

export interface AIPreviewResponse {
  engine: string;
  model_loaded: boolean;
  predicted_category: IssueCategory | null;
  resolved_category: IssueCategory;
  severity_score: number;
  priority: IssuePriority;
  confidence: number | null;
  detections: Record<string, unknown>;
  image_phash: string | null;
  potential_duplicate_id: string | null;
  nearby_open_count: number;
  annotated_image_base64: string | null;
}

export interface PlaceSearchItem {
  display_name: string;
  short_name: string;
  area: string | null;
  city: string | null;
  latitude: number;
  longitude: number;
  source: string;
}

export interface ReverseGeocodeItem {
  display_name: string;
  address: string;
  ward: string | null;
}
