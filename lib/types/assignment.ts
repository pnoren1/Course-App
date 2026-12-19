import { SubmissionStatusType } from './submission-status';

export interface Assignment {
  id: number;
  title: string;
  description: string | null;
  unit_id: number | string;
  due_date?: string | null;
  max_file_size_mb: number;
  allowed_file_types: string[];
  created_at: string;
  updated_at: string;
  estimated_duration_minutes?: number | null;
  required_files: RequiredFile[];
}

export interface RequiredFile {
  id: string;
  name: string;
  order: number;
  example: string;
  // file_type": "image/png",
  description: string;
}

export interface AssignmentSubmission {
  id: number;
  assignment_id: number;
  user_id: string;
  submission_date: string;
  status: SubmissionStatusType;
  created_at: string;
  /** Snapshot taken at submission time: submitted after the assignment's period ended */
  is_late?: boolean;
  /** Snapshot of the effective late penalty percent (0–100) at submission time */
  late_penalty_percent?: number | null;
  /** Final grade (0–100), set when the submission is approved */
  grade?: number | null;
  feedback?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
}

export interface SubmissionFile {
  id: number;
  submission_id: number;
  original_filename: string;
  stored_filename: string;
  storage_path: string;
  file_size_bytes: number;
  file_type: string;
  uploaded_at: string;
}

export interface SubmissionComment {
  id: number;
  submission_id: number;
  user_id: string;
  comment: string;
  is_internal: boolean;
  created_at: string;
  updated_at: string;
  user_profile?: {
    user_id: string;
    user_name: string | null;
    email: string;
    role: string;
    organization_id: string | null;
    group_id: string | null;
    organization?: {
      id: string;
      name: string;
    } | null;
    group?: {
      id: string;
      name: string;
      organization_id: string;
    } | null;
  } | null;
}

export interface AssignmentDisplayProps {
  assignment: Assignment;
  userSubmission?: AssignmentSubmission;
  onSubmissionComplete?: (submission: AssignmentSubmission) => void;
}