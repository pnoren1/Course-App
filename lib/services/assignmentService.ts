import { rlsSupabase } from '../supabase';
import { Assignment, AssignmentSubmission, SubmissionFile } from '../types/assignment';
import { Database } from '../types/database.types';
import { fileService } from './fileService';

export class AssignmentService {
  async getAllAssignments(): Promise<Assignment[]> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignments')
        .select('*')
        .order('unit_id', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Error fetching all assignments:', error);
        throw error;
      }

      return (data as Database['public']['Tables']['assignments']['Row'][]) || [];
    } catch (error) {
      console.error('Error in getAllAssignments:', error);
      throw error;
    }
  }

  async getAssignmentsByUnit(unitId: number | string): Promise<Assignment[]> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignments')
        .select('*')
        .eq('unit_id', unitId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Error fetching assignments:', error);
        throw error;
      }

      return (data as Database['public']['Tables']['assignments']['Row'][]) || [];
    } catch (error) {
      console.error('Error in getAssignmentsByUnit:', error);
      throw error;
    }
  }

  async getSubmissionsByUser(userId: string): Promise<AssignmentSubmission[]> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .select('*')
        .eq('user_id', userId)
        .order('submission_date', { ascending: false });

      if (error) {
        console.error('Error fetching submissions:', error);
        throw error;
      }

      return (data as AssignmentSubmission[]) || [];
    } catch (error) {
      console.error('Error in getSubmissionsByUser:', error);
      throw error;
    }
  }

  async getAllSubmissions(): Promise<AssignmentSubmission[]> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .select(`
          *,
          assignment:assignments(*),
          user_profile:user_profile!assignment_submissions_user_id_fkey(*)
        `)
        .order('submission_date', { ascending: false });

      if (error) {
        console.error('Error fetching all submissions:', error);
        throw error;
      }

      return (data as any[]) || [];
    } catch (error) {
      console.error('Error in getAllSubmissions:', error);
      throw error;
    }
  }

  async getSubmissionsByStatus(status: string): Promise<AssignmentSubmission[]> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .select(`
          *,
          assignment:assignments(*),
          user_profile:user_profile!assignment_submissions_user_id_fkey(*)
        `)
        .eq('status', status)
        .order('submission_date', { ascending: false });

      if (error) {
        console.error('Error fetching submissions by status:', error);
        throw error;
      }

      return (data as any[]) || [];
    } catch (error) {
      console.error('Error in getSubmissionsByStatus:', error);
      throw error;
    }
  }

  async getSubmissionsByAssignment(assignmentId: number): Promise<AssignmentSubmission[]> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .select(`
          *,
          assignment:assignments(*),
          user_profile:user_profile!assignment_submissions_user_id_fkey(*)
        `)
        .eq('assignment_id', assignmentId)
        .order('submission_date', { ascending: false });

      if (error) {
        console.error('Error fetching submissions by assignment:', error);
        throw error;
      }

      return (data as any[]) || [];
    } catch (error) {
      console.error('Error in getSubmissionsByAssignment:', error);
      throw error;
    }
  }

  async getUserSubmissionForAssignment(userId: string, assignmentId: number): Promise<AssignmentSubmission | null> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .select('*')
        .eq('user_id', userId)
        .eq('assignment_id', assignmentId)
        .single();

      if (error && error.code !== 'PGRST116') {
        console.error('Error fetching user submission:', error);
        throw error;
      }

      return (data as AssignmentSubmission) || null;
    } catch (error) {
      console.error('Error in getUserSubmissionForAssignment:', error);
      throw error;
    }
  }

  async createSubmission(submission: Omit<AssignmentSubmission, 'id' | 'created_at'>): Promise<AssignmentSubmission> {
    try {
      // is_late / late_penalty_percent are set by the DB trigger
      // set_submission_late_snapshot (DB clock, Israel time) — never by the client.
      const { is_late: _isLate, late_penalty_percent: _penalty, ...row } =
        submission as typeof submission & { is_late?: unknown; late_penalty_percent?: unknown };
      void _isLate;
      void _penalty;

      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .insert(row)
        .select()
        .single();

      if (error) {
        console.error('Error creating submission:', error);
        throw error;
      }

      return data as AssignmentSubmission;
    } catch (error) {
      console.error('Error in createSubmission:', error);
      throw error;
    }
  }

  async updateSubmission(id: number, updates: Partial<AssignmentSubmission>): Promise<AssignmentSubmission> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating submission:', error);
        throw error;
      }

      return data as AssignmentSubmission;
    } catch (error) {
      console.error('Error in updateSubmission:', error);
      throw error;
    }
  }

  async updateSubmissionStatus(id: number, status: string): Promise<AssignmentSubmission> {
    try {
      const { data, error } = await rlsSupabase
        .from('assignment_submissions')
        .update({ status })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Error updating submission status:', error);
        throw new Error(`Failed to update submission status: ${error.message || error.code || 'Unknown error'}`);
      }

      return data as AssignmentSubmission;
    } catch (error: any) {
      console.error('Error in updateSubmissionStatus:', error);
      throw error;
    }
  }

  async getSubmissionFiles(submissionId: number): Promise<SubmissionFile[]> {
    return fileService.getFilesBySubmission(submissionId);
  }
}

export const assignmentService = new AssignmentService();