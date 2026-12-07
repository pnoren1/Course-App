// Import assignment types
import { Assignment, AssignmentSubmission } from '../../lib/types/assignment';
import type { LessonTypeValue } from '../../lib/types/lesson-type';

export type Lesson = {
  id: number;
  title: string;
  order: number;
  displayNumber?: number; // מספר רץ לתצוגה, מחושב בטעינת הקורס
  duration?: string | null;
  durationSeconds?: number | null;
  locked?: boolean | null;
  lessonType?: LessonTypeValue; // 'video' (default) | 'text'
  content?: string | null; // Markdown content for text lessons
  embedUrl?: string;
  slug: string;
  description?: string | null;
  is_lab?: boolean | null; // Optional lab indicator
  resources?: LessonResource[];
};

export type LessonResource = {
  label: string;
  url: string;
};

export type LessonFile = {
  id: number;
  lesson_id: number;
  file_name: string;
  file_url: string;
  file_type?: string | null;
  file_size?: number | null;
  created_at?: string | null;
};

// Base unit type from database
export type BaseUnit = {
  id: number | string; // Support both INTEGER and UUID IDs
  title: string;
  description?: string | null;
  order: number;
  order_number?: number; // For database compatibility
  created_at?: string;
  updated_at?: string;
};

// Full unit type with lessons for course display
export type Unit = BaseUnit & {
  lessons: Lesson[];
  assignment?: Assignment; // Optional assignment for the unit
  assignments?: Assignment[]; // Optional assignments array for the unit
};

// Extended types for course with assignment data
export type UnitWithSubmission = Unit & {
  assignment?: Assignment & {
    userSubmission?: AssignmentSubmission;
  };
};

export type CourseData = {
  schemaVersion: number;
  units: Unit[];
};

// Props for components that need assignment data
export interface CoursePageProps {
  units: UnitWithSubmission[];
  userId?: string;
}

export interface UnitSectionProps {
  unit: UnitWithSubmission;
  userId?: string;
  onAssignmentSubmit?: (submission: AssignmentSubmission) => void;
}