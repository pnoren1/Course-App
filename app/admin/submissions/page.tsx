"use client";

import { useState, useEffect } from 'react';
import AdminLayout from '@/app/components/AdminLayout';
import { rlsSupabase } from '@/lib/supabase';
import { Assignment, AssignmentSubmission } from '@/lib/types/assignment';
import { SubmissionStatus, getSubmissionStatusLabel, getSubmissionStatusStyle, SubmissionStatusType } from '@/lib/types/submission-status';
import { UserWithGroup } from '@/lib/services/userService';
import SubmissionManager from '@/app/components/SubmissionManager';
import SubmissionExport from '@/app/components/SubmissionExport';
import AdminToast from '@/app/components/AdminToast';
import { authenticatedFetch } from '@/lib/utils/api-helpers';

interface SubmissionWithDetails extends AssignmentSubmission {
  assignment: Assignment;
  user_profile: UserWithGroup;
  files_count: number;
  comments_count?: number;
}

export default function SubmissionsPage() {
  const [submissions, setSubmissions] = useState<SubmissionWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSubmission, setSelectedSubmission] = useState<SubmissionWithDetails | null>(null);
  const [gradeOverrides, setGradeOverrides] = useState<Record<number, string>>({});
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // סינון סטטוס התחלתי מה-URL (למשל ?status=submitted מקוביית "הגשות ממתינות" בלוח הבקרה).
  // נקרא לפני שההרשאות מוכנות, כך שהשליפה הראשונה כבר מסוננת.
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get('status');
    if (status && (Object.values(SubmissionStatus) as string[]).includes(status)) {
      setStatusFilter(status);
    }
  }, []);
  const [assignmentFilter, setAssignmentFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [dateFilter, setDateFilter] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [organizationFilter, setOrganizationFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [isSearchExpanded, setIsSearchExpanded] = useState<boolean>(false);
  const [organizations, setOrganizations] = useState<Array<{id: string, name: string}>>([]);
  const [groups, setGroups] = useState<Array<{id: string, name: string, organization_id: string}>>([]);
  const [expandedOrganizations, setExpandedOrganizations] = useState<Set<string>>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('submissions-expanded-orgs');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    }
    return new Set();
  });
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('submissions-expanded-groups');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    }
    return new Set();
  });
  const [selectedSubmissions, setSelectedSubmissions] = useState<Set<number>>(new Set());
  const [showBulkActions, setShowBulkActions] = useState(false);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [serverCounts, setServerCounts] = useState({ total: 0, submitted: 0, needs_revision: 0, approved: 0 });
  const [permissionsReady, setPermissionsReady] = useState(false);
  const PAGE_SIZE = 100;

  useEffect(() => {
    // Check user permissions first - runs only once on mount
    const checkPermissions = async () => {
      try {
        const { user } = await rlsSupabase.getCurrentUser();
        
        if (!user) {
          console.error('No user found');
          return;
        }

        const { isAdmin } = await rlsSupabase.isAdmin();
        
        // בדיקה נוספת אם המשתמש הוא מנהל ארגון
        let hasAdminAccess = isAdmin;
        if (!isAdmin) {
          try {
            const { data: profile, error } = await rlsSupabase.from('user_profile')
              .select('*')
              .eq('user_id', user.id)
              .single();
            
            if (error) {
              console.error('Error fetching user profile:', error);
            } else {
              hasAdminAccess = (profile as any)?.role === 'org_admin';
            }
          } catch (error) {
            console.error('Error checking user role:', error);
          }
        }
        
        if (!hasAdminAccess) {
          console.error('User is not admin');
          return;
        }
        
        // If we get here, user has permissions
        loadAssignments();
        loadOrganizations();
        loadGroups();
        setPermissionsReady(true);
      } catch (error) {
        console.error('Error checking permissions:', error);
      }
    };

    checkPermissions();
  }, []); // Empty dependency array - runs only once on mount

  useEffect(() => {
    // Keyboard shortcuts - separate effect
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ctrl/Cmd + R to refresh
      if ((event.ctrlKey || event.metaKey) && event.key === 'r') {
        event.preventDefault();
        loadSubmissions(currentPage);
      }
      
      // Escape to close modal
      if (event.key === 'Escape' && selectedSubmission) {
        setSelectedSubmission(null);
      }
      
      // Escape to close bulk actions dropdown
      if (event.key === 'Escape' && showBulkActions) {
        setShowBulkActions(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSubmission, showBulkActions, currentPage]); // Only for keyboard shortcuts

  useEffect(() => {
    // Close bulk actions dropdown when clicking outside
    const handleClickOutside = (event: MouseEvent) => {
      if (showBulkActions) {
        const target = event.target as HTMLElement;
        if (!target.closest('.relative')) {
          setShowBulkActions(false);
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showBulkActions]);

  const loadAssignments = async () => {
    try {
      const { data, error } = await rlsSupabase
        .from('assignments')
        .select('*')
        .order('title');

      if (error) throw error;
      setAssignments((data || []) as any[]);
    } catch (error) {
      console.error('Error loading assignments:', error);
    }
  };

  const loadOrganizations = async () => {
    try {
      const { data, error } = await rlsSupabase
        .from('organizations')
        .select('id, name')
        .eq('is_active', true)
        .order('name');

      if (error) throw error;
      setOrganizations((data || []) as any[]);
    } catch (error) {
      console.error('Error loading organizations:', error);
    }
  };

  const loadGroups = async () => {
    try {
      const { data, error } = await rlsSupabase
        .from('groups')
        .select('id, name, organization_id')
        .order('name');

      if (error) throw error;
      setGroups((data || []) as any[]);
    } catch (error) {
      console.error('Error loading groups:', error);
    }
  };

  const loadSubmissions = async (pageToLoad: number = 1) => {
    try {
      setLoading(true);

      const params = new URLSearchParams();
      params.set('page', String(pageToLoad));
      params.set('limit', String(PAGE_SIZE));
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (assignmentFilter !== 'all') params.set('assignment_id', assignmentFilter);
      if (organizationFilter !== 'all') params.set('organization_id', organizationFilter);
      if (groupFilter !== 'all') params.set('group_id', groupFilter);
      if (searchTerm) params.set('search', searchTerm);
      if (dateFilter.from) params.set('date_from', dateFilter.from);
      if (dateFilter.to) params.set('date_to', dateFilter.to);

      const response = await authenticatedFetch(`/api/admin/submissions?${params.toString()}`);

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to fetch submissions');
      }

      const { submissions: fetched, total, totalPages: pages, counts } = await response.json();

      const submissionsWithDetails = (fetched || []).map((item: any) => ({
        ...item,
        files_count: item.files_count ?? 0,
        comments_count: item.comments_count ?? 0,
      })) as SubmissionWithDetails[];

      setSubmissions(submissionsWithDetails);
      setTotalCount(total ?? 0);
      setTotalPages(pages ?? 0);
      setServerCounts(counts ?? { total: 0, submitted: 0, needs_revision: 0, approved: 0 });
    } catch (error) {
      console.error('Error loading submissions:', error);
    } finally {
      setLoading(false);
    }
  };

  // Refetch whenever the page or any filter changes (debounced for a snappier search)
  useEffect(() => {
    if (!permissionsReady) return;
    const timeout = setTimeout(() => {
      loadSubmissions(currentPage);
    }, searchTerm ? 400 : 0);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissionsReady, currentPage, statusFilter, assignmentFilter, organizationFilter, groupFilter, dateFilter.from, dateFilter.to, searchTerm]);

  // When filters change, jump back to the first page
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, assignmentFilter, organizationFilter, groupFilter, dateFilter.from, dateFilter.to, searchTerm]);

  const updateSubmissionStatus = async (
    submissionId: number,
    newStatus: SubmissionStatusType,
    gradeOverride?: number | null
  ) => {
    try {
      const response = await authenticatedFetch('/api/admin/submissions', {
        method: 'PATCH',
        body: JSON.stringify({
          submissionId,
          status: newStatus,
          ...(gradeOverride !== undefined ? { gradeOverride } : {})
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update submission status');
      }

      const { submission } = await response.json();

      // Update local state (whole row — grade/is_late/status may all change)
      setSubmissions(prev =>
        prev.map(sub =>
          sub.id === submissionId
            ? { ...sub, ...submission }
            : sub
        )
      );

      // Refresh counts from the server (stats cards)
      loadSubmissions(currentPage);

      if (selectedSubmission?.id === submissionId) {
        setSelectedSubmission(prev =>
          prev ? { ...prev, ...submission } : null
        );
      }

      // Show success toast
      const statusLabels = {
        [SubmissionStatus.SUBMITTED]: getSubmissionStatusLabel(SubmissionStatus.SUBMITTED),
        [SubmissionStatus.APPROVED]: getSubmissionStatusLabel(SubmissionStatus.APPROVED),
        [SubmissionStatus.NEEDS_REVISION]: getSubmissionStatusLabel(SubmissionStatus.NEEDS_REVISION)
      };
      setToast({
        message:
          `סטטוס ההגשה עודכן ל: ${statusLabels[newStatus as keyof typeof statusLabels]}` +
          (newStatus === SubmissionStatus.APPROVED && submission?.grade != null ? ` (ציון: ${submission.grade})` : ''),
        type: 'success'
      });
    } catch (error: any) {
      console.error('Error updating submission status:', error.message || error);
      setToast({
        message: `שגיאה בעדכון סטטוס ההגשה: ${error.message || 'שגיאה לא ידועה'}`,
        type: 'error'
      });
      throw error;
    }
  };

  const bulkUpdateSubmissionStatus = async (newStatus: SubmissionStatusType) => {
    if (selectedSubmissions.size === 0) return;

    try {
      setBulkUpdating(true);
      const submissionIds = Array.from(selectedSubmissions);

      const response = await authenticatedFetch('/api/admin/submissions/bulk-update', {
        method: 'POST',
        body: JSON.stringify({
          submissionIds,
          status: newStatus
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update submissions');
      }

      const { updatedCount } = await response.json();

      // Refresh the current page so counts and statuses come back accurate from the server
      await loadSubmissions(currentPage);

      // Clear selection
      setSelectedSubmissions(new Set());
      setShowBulkActions(false);

      // Show success toast
      const statusLabels = {
        [SubmissionStatus.SUBMITTED]: getSubmissionStatusLabel(SubmissionStatus.SUBMITTED),
        [SubmissionStatus.APPROVED]: getSubmissionStatusLabel(SubmissionStatus.APPROVED),
        [SubmissionStatus.NEEDS_REVISION]: getSubmissionStatusLabel(SubmissionStatus.NEEDS_REVISION)
      };
      setToast({
        message: `${updatedCount} הגשות עודכנו ל: ${statusLabels[newStatus as keyof typeof statusLabels]}`,
        type: 'success'
      });
    } catch (error: any) {
      console.error('Error bulk updating submissions:', error.message || error);
      setToast({
        message: `שגיאה בעדכון ההגשות: ${error.message || 'שגיאה לא ידועה'}`,
        type: 'error'
      });
    } finally {
      setBulkUpdating(false);
    }
  };

  const toggleSubmissionSelection = (submissionId: number) => {
    setSelectedSubmissions(prev => {
      const newSet = new Set(prev);
      if (newSet.has(submissionId)) {
        newSet.delete(submissionId);
      } else {
        newSet.add(submissionId);
      }
      return newSet;
    });
  };

  const toggleGroupSelection = (groupSubmissions: SubmissionWithDetails[]) => {
    const groupIds = groupSubmissions.map(s => s.id);
    const allSelected = groupIds.every(id => selectedSubmissions.has(id));
    
    setSelectedSubmissions(prev => {
      const newSet = new Set(prev);
      if (allSelected) {
        groupIds.forEach(id => newSet.delete(id));
      } else {
        groupIds.forEach(id => newSet.add(id));
      }
      return newSet;
    });
  };

  const toggleOrganizationSelection = (orgSubmissions: SubmissionWithDetails[]) => {
    const orgIds = orgSubmissions.map(s => s.id);
    const allSelected = orgIds.every(id => selectedSubmissions.has(id));
    
    setSelectedSubmissions(prev => {
      const newSet = new Set(prev);
      if (allSelected) {
        orgIds.forEach(id => newSet.delete(id));
      } else {
        orgIds.forEach(id => newSet.add(id));
      }
      return newSet;
    });
  };

  const toggleSelectAll = () => {
    const allIds = filteredSubmissions.map(s => s.id);
    const allSelected = allIds.every(id => selectedSubmissions.has(id));
    
    if (allSelected) {
      setSelectedSubmissions(new Set());
    } else {
      setSelectedSubmissions(new Set(allIds));
    }
  };

  const getGroupCheckboxState = (groupSubmissions: SubmissionWithDetails[]) => {
    const groupIds = groupSubmissions.map(s => s.id);
    const selectedCount = groupIds.filter(id => selectedSubmissions.has(id)).length;
    
    if (selectedCount === 0) return 'none';
    if (selectedCount === groupIds.length) return 'all';
    return 'some';
  };

  const getOrgCheckboxState = (orgSubmissions: SubmissionWithDetails[]) => {
    const orgIds = orgSubmissions.map(s => s.id);
    const selectedCount = orgIds.filter(id => selectedSubmissions.has(id)).length;
    
    if (selectedCount === 0) return 'none';
    if (selectedCount === orgIds.length) return 'all';
    return 'some';
  };

  // Most filters are applied server-side; only "with_comments" remains a local filter
  const filteredSubmissions = statusFilter === 'with_comments'
    ? submissions.filter(submission => (submission.comments_count || 0) > 0)
    : submissions;

  // Group submissions by organization and group
  const groupedSubmissions = filteredSubmissions.reduce((acc, submission) => {
    const orgName = submission.user_profile?.organization?.name || 'ללא ארגון';
    const groupName = submission.user_profile?.group?.name || 'ללא קבוצה';
    
    if (!acc[orgName]) {
      acc[orgName] = {};
    }
    
    if (!acc[orgName][groupName]) {
      acc[orgName][groupName] = [];
    }
    
    acc[orgName][groupName].push(submission);
    return acc;
  }, {} as Record<string, Record<string, SubmissionWithDetails[]>>);

  const toggleOrganization = (orgName: string) => {
    const newExpanded = new Set(expandedOrganizations);
    if (newExpanded.has(orgName)) {
      newExpanded.delete(orgName);
    } else {
      newExpanded.add(orgName);
    }
    setExpandedOrganizations(newExpanded);
    localStorage.setItem('submissions-expanded-orgs', JSON.stringify([...newExpanded]));
  };

  const toggleGroup = (groupKey: string) => {
    const newExpanded = new Set(expandedGroups);
    if (newExpanded.has(groupKey)) {
      newExpanded.delete(groupKey);
    } else {
      newExpanded.add(groupKey);
    }
    setExpandedGroups(newExpanded);
    localStorage.setItem('submissions-expanded-groups', JSON.stringify([...newExpanded]));
  };

  const expandAllOrganizations = () => {
    const allOrgNames = Object.keys(groupedSubmissions);
    setExpandedOrganizations(new Set(allOrgNames));
    localStorage.setItem('submissions-expanded-orgs', JSON.stringify(allOrgNames));
    
    // Also expand all groups
    const allGroupKeys: string[] = [];
    Object.entries(groupedSubmissions).forEach(([orgName, groups]) => {
      Object.keys(groups).forEach(groupName => {
        allGroupKeys.push(`${orgName}-${groupName}`);
      });
    });
    setExpandedGroups(new Set(allGroupKeys));
    localStorage.setItem('submissions-expanded-groups', JSON.stringify(allGroupKeys));
  };

  const collapseAllOrganizations = () => {
    setExpandedOrganizations(new Set());
    setExpandedGroups(new Set());
    localStorage.setItem('submissions-expanded-orgs', JSON.stringify([]));
    localStorage.setItem('submissions-expanded-groups', JSON.stringify([]));
  };

  const getGroupStats = (submissions: SubmissionWithDetails[]) => {
    const stats = {
      total: submissions.length,
      submitted: submissions.filter(s => s.status === SubmissionStatus.SUBMITTED).length,
      needs_revision: submissions.filter(s => s.status === SubmissionStatus.NEEDS_REVISION).length,
      approved: submissions.filter(s => s.status === SubmissionStatus.APPROVED).length,
    };
    return stats;
  };

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      [SubmissionStatus.SUBMITTED]: { label: getSubmissionStatusLabel(SubmissionStatus.SUBMITTED), color: getSubmissionStatusStyle(SubmissionStatus.SUBMITTED) },
      [SubmissionStatus.APPROVED]: { label: getSubmissionStatusLabel(SubmissionStatus.APPROVED), color: getSubmissionStatusStyle(SubmissionStatus.APPROVED) },
      [SubmissionStatus.NEEDS_REVISION]: { label: getSubmissionStatusLabel(SubmissionStatus.NEEDS_REVISION), color: getSubmissionStatusStyle(SubmissionStatus.NEEDS_REVISION) }
    };
    
    const config = statusConfig[status as keyof typeof statusConfig] || 
                  { label: status, color: 'bg-gray-100 text-gray-800' };
    
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${config.color}`}>
        {config.label}
      </span>
    );
  };

  const handleStatusCardClick = (status: string) => {
    if (statusFilter === status) {
      // אם הקוביה כבר פעילה, בטל את הסינון
      setStatusFilter('all');
    } else {
      // אחרת, הגדר את הסינון לסטטוס הנבחר
      setStatusFilter(status);
    }
  };

  return (
    <AdminLayout 
      title="ניהול הגשות" 
      description="צפייה וניהול הגשות המטלות"
      icon={
        <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      }
    >
      <div className="space-y-6">
        {/* Quick Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <button
            onClick={() => {
              // בטל את כל הסינונים
              setStatusFilter('all');
              setAssignmentFilter('all');
              setOrganizationFilter('all');
              setGroupFilter('all');
              setSearchTerm('');
              setDateFilter({ from: '', to: '' });
            }}
            className={`bg-white rounded-lg border p-3 w-full text-right transition-all hover:shadow-md ${
              statusFilter === 'all' && 
              assignmentFilter === 'all' && 
              organizationFilter === 'all' && 
              groupFilter === 'all' && 
              searchTerm === '' && 
              dateFilter.from === '' && 
              dateFilter.to === ''
                ? 'border-blue-400 border-2 shadow-sm' 
                : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-lg ${
                statusFilter === 'all' && 
                assignmentFilter === 'all' && 
                organizationFilter === 'all' && 
                groupFilter === 'all' && 
                searchTerm === '' && 
                dateFilter.from === '' && 
                dateFilter.to === ''
                  ? 'bg-blue-200' 
                  : 'bg-blue-100'
              }`}>
                <svg className={`w-4 h-4 ${
                  statusFilter === 'all' && 
                  assignmentFilter === 'all' && 
                  organizationFilter === 'all' && 
                  groupFilter === 'all' && 
                  searchTerm === '' && 
                  dateFilter.from === '' && 
                  dateFilter.to === ''
                    ? 'text-blue-700' 
                    : 'text-blue-600'
                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-2xl font-bold text-slate-900">{serverCounts.total}</p>
                <p className="text-xs text-slate-500">סה"כ הגשות</p>
              </div>
            </div>
          </button>

          <button
            onClick={() => handleStatusCardClick('submitted')}
            className={`bg-white rounded-lg border p-3 w-full text-right transition-all hover:shadow-md ${
              statusFilter === 'submitted' 
                ? 'border-orange-400 border-2 shadow-sm' 
                : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-lg ${
                statusFilter === 'submitted' ? 'bg-orange-200' : 'bg-orange-100'
              }`}>
                <svg className={`w-4 h-4 ${
                  statusFilter === 'submitted' ? 'text-orange-700' : 'text-orange-600'
                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-2xl font-bold text-slate-900">
                  {serverCounts.submitted}
                </p>
                <p className="text-xs text-slate-500">ממתינות</p>
              </div>
            </div>
          </button>

          <button
            onClick={() => handleStatusCardClick(SubmissionStatus.APPROVED)}
            className={`bg-white rounded-lg border p-3 w-full text-right transition-all hover:shadow-md ${
              statusFilter === SubmissionStatus.APPROVED 
                ? 'border-emerald-400 border-2 shadow-sm' 
                : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-lg ${
                statusFilter === SubmissionStatus.APPROVED ? 'bg-emerald-200' : 'bg-emerald-100'
              }`}>
                <svg className={`w-4 h-4 ${
                  statusFilter === SubmissionStatus.APPROVED ? 'text-emerald-700' : 'text-emerald-600'
                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-2xl font-bold text-slate-900">
                  {serverCounts.approved}
                </p>
                <p className="text-xs text-slate-500">אושרו</p>
              </div>
            </div>
          </button>

          <button
            onClick={() => handleStatusCardClick('needs_revision')}
            className={`bg-white rounded-lg border p-3 w-full text-right transition-all hover:shadow-md ${
              statusFilter === 'needs_revision' 
                ? 'border-yellow-400 border-2 shadow-sm' 
                : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-lg ${
                statusFilter === 'needs_revision' ? 'bg-yellow-200' : 'bg-yellow-100'
              }`}>
                <svg className={`w-4 h-4 ${
                  statusFilter === 'needs_revision' ? 'text-yellow-700' : 'text-yellow-600'
                }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-2xl font-bold text-slate-900">
                  {serverCounts.needs_revision}
                </p>
                <p className="text-xs text-slate-500">דורשות תיקון</p>
              </div>
            </div>
          </button>
        </div>
        {/* Filters */}
        <div className="bg-white rounded-lg border border-slate-200">
          {/* Search Toggle Header */}
          <div 
            className="flex items-center justify-between p-4 cursor-pointer hover:bg-slate-50 transition-colors border-b border-slate-200"
            onClick={() => setIsSearchExpanded(!isSearchExpanded)}
          >
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center justify-center w-8 h-8 bg-blue-100 rounded-lg">
                <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-medium text-slate-900">חיפוש וסינון</h3>
                <p className="text-xs text-slate-500">
                  {isSearchExpanded ? 'לחץ כדי לכווץ' : 'לחץ כדי להרחיב את אפשרויות החיפוש'}
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              {/* Active filters indicator */}
              {(statusFilter !== 'all' || assignmentFilter !== 'all' || organizationFilter !== 'all' || groupFilter !== 'all' || searchTerm !== '' || dateFilter.from !== '' || dateFilter.to !== '') && (
                <span className="inline-flex items-center px-2 py-1 bg-blue-100 text-blue-800 text-xs font-medium rounded-full">
                  סינונים פעילים
                </span>
              )}
              
              <svg 
                className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${isSearchExpanded ? 'rotate-180' : ''}`} 
                fill="none" 
                stroke="currentColor" 
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </div>

          {/* Expandable Search Content */}
          {isSearchExpanded && (
            <div className="p-6 border-t border-slate-100">
              <div className="flex flex-col gap-4">
                {/* Search */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    חיפוש
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="חפש לפי שם משתמש, אימייל או שם מטלה..."
                      className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                    <svg className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                </div>

                {/* Filters Row */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      סינון לפי סטטוס
                    </label>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="all">כל הסטטוסים</option>
                      <option value={SubmissionStatus.SUBMITTED}>{getSubmissionStatusLabel(SubmissionStatus.SUBMITTED)}</option>
                      <option value={SubmissionStatus.NEEDS_REVISION}>{getSubmissionStatusLabel(SubmissionStatus.NEEDS_REVISION)}</option>
                      <option value={SubmissionStatus.APPROVED}>{getSubmissionStatusLabel(SubmissionStatus.APPROVED)}</option>
                      <option value="with_comments">עם הערות</option>
                    </select>
                  </div>
                  
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      סינון לפי מטלה
                    </label>
                    <select
                      value={assignmentFilter}
                      onChange={(e) => setAssignmentFilter(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="all">כל המטלות</option>
                      {assignments.map(assignment => (
                        <option key={assignment.id} value={assignment.id.toString()}>
                          {assignment.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Organization and Group Filters */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      סינון לפי ארגון
                    </label>
                    <select
                      value={organizationFilter}
                      onChange={(e) => {
                        setOrganizationFilter(e.target.value);
                        // Reset group filter when organization changes
                        if (e.target.value !== organizationFilter) {
                          setGroupFilter('all');
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="all">כל הארגונים</option>
                      {organizations.map(org => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      סינון לפי קבוצה
                    </label>
                    <select
                      value={groupFilter}
                      onChange={(e) => setGroupFilter(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      disabled={organizationFilter === 'all'}
                    >
                      <option value="all">כל הקבוצות</option>
                      {groups
                        .filter(group => organizationFilter === 'all' || group.organization_id === organizationFilter)
                        .map(group => (
                          <option key={group.id} value={group.id}>
                            {group.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Date Filters */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      מתאריך
                    </label>
                    <input
                      type="date"
                      value={dateFilter.from}
                      onChange={(e) => setDateFilter(prev => ({ ...prev, from: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  
                  <div className="flex-1">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      עד תאריך
                    </label>
                    <input
                      type="date"
                      value={dateFilter.to}
                      onChange={(e) => setDateFilter(prev => ({ ...prev, to: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>

                  {/* Clear Filters */}
                  {(statusFilter !== 'all' || assignmentFilter !== 'all' || organizationFilter !== 'all' || groupFilter !== 'all' || searchTerm !== '' || dateFilter.from !== '' || dateFilter.to !== '') && (
                    <div className="flex items-end">
                      <button
                        onClick={() => {
                          setStatusFilter('all');
                          setAssignmentFilter('all');
                          setOrganizationFilter('all');
                          setGroupFilter('all');
                          setSearchTerm('');
                          setDateFilter({ from: '', to: '' });
                        }}
                        className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                      >
                        נקה סינונים
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Submissions List */}
        <div className="bg-white rounded-lg border border-slate-200">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              {filteredSubmissions.length > 0 && (
                <input
                  type="checkbox"
                  checked={filteredSubmissions.length > 0 && filteredSubmissions.every(s => selectedSubmissions.has(s.id))}
                  ref={(el) => {
                    if (el) {
                      const allIds = filteredSubmissions.map(s => s.id);
                      const selectedCount = allIds.filter(id => selectedSubmissions.has(id)).length;
                      el.indeterminate = selectedCount > 0 && selectedCount < allIds.length;
                    }
                  }}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                  title="בחר הכל"
                />
              )}
              <h3 className="text-lg font-semibold text-slate-900">
                הגשות ({totalCount})
                {totalPages > 1 && (
                  <span className="text-sm font-normal text-slate-500 mr-2">
                    (עמוד {currentPage} מתוך {totalPages})
                  </span>
                )}
                {selectedSubmissions.size > 0 && (
                  <span className="text-blue-600 mr-2">
                    ({selectedSubmissions.size} מסומנות)
                  </span>
                )}
              </h3>
            </div>
            
            <div className="flex items-center gap-2">
              {selectedSubmissions.size > 0 && (
                <div className="relative">
                  <button
                    onClick={() => setShowBulkActions(!showBulkActions)}
                    disabled={bulkUpdating}
                    className="inline-flex items-center gap-2 px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
                  >
                    {bulkUpdating ? (
                      <>
                        <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 818-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 714 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        מעדכן...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                        עדכן סטטוס למסומנות
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
                        </svg>
                      </>
                    )}
                  </button>
                  
                  {showBulkActions && !bulkUpdating && (
                    <div className="absolute left-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-slate-200 z-10">
                      <button
                        onClick={() => bulkUpdateSubmissionStatus(SubmissionStatus.APPROVED)}
                        className="w-full px-4 py-2 text-right text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition-colors flex items-center gap-2"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        {getSubmissionStatusLabel(SubmissionStatus.APPROVED)}
                      </button>
                      <button
                        onClick={() => bulkUpdateSubmissionStatus(SubmissionStatus.NEEDS_REVISION)}
                        className="w-full px-4 py-2 text-right text-sm text-slate-700 hover:bg-yellow-50 hover:text-yellow-700 transition-colors flex items-center gap-2"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                        </svg>
                        {getSubmissionStatusLabel(SubmissionStatus.NEEDS_REVISION)}
                      </button>
                    </div>
                  )}
                </div>
              )}
              
              {Object.keys(groupedSubmissions).length > 0 && (
                <>
                  <button
                    onClick={expandAllOrganizations}
                    className="inline-flex items-center gap-2 px-3 py-2 text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors text-sm"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
                    </svg>
                    הרחב הכל
                  </button>
                  
                  <button
                    onClick={collapseAllOrganizations}
                    className="inline-flex items-center gap-2 px-3 py-2 text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors text-sm"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 15l7-7 7 7" />
                    </svg>
                    כווץ הכל
                  </button>
                </>
              )}
              
              <button
                onClick={() => loadSubmissions(currentPage)}
                disabled={loading}
                className="inline-flex items-center gap-2 px-3 py-2 text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
                title="רענן רשימה (Ctrl+R)"
              >
                <svg className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                רענן
              </button>
              
              <SubmissionExport
                submissions={filteredSubmissions}
                exportUrl={`/api/admin/submissions?${(() => {
                  const p = new URLSearchParams();
                  p.set('export', '1');
                  p.set('page', '1');
                  p.set('limit', '5000');
                  if (statusFilter !== 'all' && statusFilter !== 'with_comments') p.set('status', statusFilter);
                  if (assignmentFilter !== 'all') p.set('assignment_id', assignmentFilter);
                  if (organizationFilter !== 'all') p.set('organization_id', organizationFilter);
                  if (groupFilter !== 'all') p.set('group_id', groupFilter);
                  if (searchTerm) p.set('search', searchTerm);
                  if (dateFilter.from) p.set('date_from', dateFilter.from);
                  if (dateFilter.to) p.set('date_to', dateFilter.to);
                  return p.toString();
                })()}`}
              />
            </div>
          </div>
          
          {loading ? (
            <div className="p-8 text-center">
              <div className="inline-flex items-center gap-2 text-slate-600">
                <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                טוען הגשות...
              </div>
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="p-8 text-center">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-slate-100 rounded-lg mb-4">
                <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-lg font-medium text-slate-900 mb-2">לא נמצאו הגשות</h3>
              <p className="text-slate-500 mb-4">
                {submissions.length === 0 
                  ? 'עדיין לא הוגשו מטלות במערכת'
                  : 'לא נמצאו הגשות התואמות לקריטריונים שנבחרו'
                }
              </p>
              {submissions.length > 0 && (
                <button
                  onClick={() => {
                    setStatusFilter('all');
                    setAssignmentFilter('all');
                    setOrganizationFilter('all');
                    setGroupFilter('all');
                    setSearchTerm('');
                    setDateFilter({ from: '', to: '' });
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  נקה סינונים
                </button>
              )}
            </div>
          ) : Object.keys(groupedSubmissions).length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              לא נמצאו הגשות להצגה
            </div>
          ) : (
            <div className="p-6 space-y-4">
              {Object.entries(groupedSubmissions).map(([orgName, groups]) => {
                const orgSubmissions = Object.values(groups).flat();
                const orgCheckboxState = getOrgCheckboxState(orgSubmissions);
                
                return (
                  <div key={orgName}>
                    {/* כותרת ארגון מינימלית עם אפשרות כיווץ */}
                    <div className="flex items-center gap-2 mb-2 px-1 py-1">
                      <input
                        type="checkbox"
                        checked={orgCheckboxState === 'all'}
                        ref={(el) => {
                          if (el) {
                            el.indeterminate = orgCheckboxState === 'some';
                          }
                        }}
                        onChange={() => toggleOrganizationSelection(orgSubmissions)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                        title="בחר כל ההגשות בארגון"
                      />
                      <div 
                        className="flex items-center gap-2 flex-1 cursor-pointer hover:bg-slate-50 rounded py-1 px-2"
                        onClick={() => toggleOrganization(orgName)}
                      >
                        <svg 
                          className={`w-4 h-4 text-slate-400 transition-transform ${expandedOrganizations.has(orgName) ? '' : 'rotate-90'}`} 
                          fill="none" 
                          stroke="currentColor" 
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
                        </svg>
                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                        <h4 className="text-sm font-medium text-slate-700">{orgName}</h4>
                        <div className="flex-1 h-px bg-slate-200"></div>
                        <span className="text-xs text-slate-500">
                          {Object.values(groups).reduce((total, groupSubmissions) => total + groupSubmissions.length, 0)} הגשות
                        </span>
                        {(() => {
                          const orgStats = getGroupStats(Object.values(groups).flat());
                          return (
                            <div className="flex items-center gap-2 text-xs">
                              {orgStats.submitted > 0 && <span className="text-orange-600">{orgStats.submitted} ממתינות</span>}
                              {orgStats.approved > 0 && <span className="text-green-600">{orgStats.approved} אושרו</span>}
                              {orgStats.needs_revision > 0 && <span className="text-yellow-600">{orgStats.needs_revision} תיקון</span>}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    
                    {/* קבוצות בארגון - מוצגות רק אם הארגון לא מכווץ */}
                    {expandedOrganizations.has(orgName) && (
                      <div className="mr-4 space-y-3 mb-4">
                        {Object.entries(groups).map(([groupName, groupSubmissions]) => {
                          const groupKey = `${orgName}-${groupName}`;
                          const groupCheckboxState = getGroupCheckboxState(groupSubmissions);
                          
                          return (
                            <div key={groupName}>
                              {/* כותרת קבוצה מינימלית */}
                              <div className="flex items-center gap-2 mb-1 px-1 py-1">
                                <input
                                  type="checkbox"
                                  checked={groupCheckboxState === 'all'}
                                  ref={(el) => {
                                    if (el) {
                                      el.indeterminate = groupCheckboxState === 'some';
                                    }
                                  }}
                                  onChange={() => toggleGroupSelection(groupSubmissions)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                                  title="בחר כל ההגשות בקבוצה"
                                />
                                <div 
                                  className="flex items-center gap-2 flex-1 cursor-pointer hover:bg-slate-50 rounded py-1 px-2"
                                  onClick={() => toggleGroup(groupKey)}
                                >
                                  <svg 
                                    className={`w-3 h-3 text-slate-400 transition-transform ${expandedGroups.has(groupKey) ? '' : 'rotate-90'}`} 
                                    fill="none" 
                                    stroke="currentColor" 
                                    viewBox="0 0 24 24"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 9l-7 7-7-7" />
                                  </svg>
                                  <div className="w-1 h-1 bg-green-500 rounded-full"></div>
                                  <h5 className="text-xs font-medium text-slate-600">{groupName}</h5>
                                  <div className="flex-1 h-px bg-slate-100"></div>
                                  <span className="text-xs text-slate-400">{groupSubmissions.length}</span>
                                  {(() => {
                                    const groupStats = getGroupStats(groupSubmissions);
                                    return (
                                      <div className="flex items-center gap-1 text-xs">
                                        {groupStats.submitted > 0 && <span className="text-orange-600">{groupStats.submitted}</span>}
                                        {groupStats.approved > 0 && <span className="text-green-600">{groupStats.approved}</span>}
                                        {groupStats.needs_revision > 0 && <span className="text-yellow-600">{groupStats.needs_revision}</span>}
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>
                              
                              {/* רשימת ההגשות בקבוצה */}
                              {expandedGroups.has(groupKey) && (
                                <div className="space-y-2">
                                  {groupSubmissions.map((submission) => (
                                    <div
                                      key={submission.id}
                                      className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border-r-2 border-green-200 hover:bg-slate-100 transition-colors"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={selectedSubmissions.has(submission.id)}
                                        onChange={() => toggleSubmissionSelection(submission.id)}
                                        onClick={(e) => e.stopPropagation()}
                                        className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500"
                                      />
                                      <div 
                                        className="flex items-center justify-between flex-1 cursor-pointer"
                                        onClick={() => setSelectedSubmission(submission)}
                                      >
                                        <div className="flex items-center gap-3">
                                          <div className="w-7 h-7 bg-slate-200 rounded-full flex items-center justify-center">
                                            <svg className="w-3 h-3 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                            </svg>
                                          </div>
                                          <div>
                                            <p className="font-medium text-slate-900 text-sm">{submission.assignment.title}</p>
                                            <div className="flex items-center gap-2 text-xs text-slate-500">
                                              <span>{submission.user_profile?.user_name || 'משתמש לא ידוע'}</span>
                                              <span>•</span>
                                              <span>{new Date(submission.submission_date).toLocaleDateString('he-IL')}</span>
                                              {(submission.comments_count || 0) > 0 && (
                                                <>
                                                  <span>•</span>
                                                  <span>{submission.comments_count} הערות</span>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                          {getStatusBadge(submission.status)}
                                          {submission.is_late && submission.status !== SubmissionStatus.APPROVED && (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[11px] font-medium" title="הוגשה לאחר תום פרק הזמן של המטלה">
                                              הוגשה באיחור
                                            </span>
                                          )}
                                          {submission.is_late && submission.status !== SubmissionStatus.APPROVED && submission.late_penalty_percent != null && (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-[11px] font-medium">
                                              ציון צפוי: {Math.round(100 * (1 - Number(submission.late_penalty_percent) / 100))}
                                            </span>
                                          )}
                                          {submission.status === SubmissionStatus.APPROVED && (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                              ציון: {submission.grade ?? 100}
                                            </span>
                                          )}
                                          <span
                                            className="inline-flex items-center gap-1"
                                            title={
                                              submission.status === SubmissionStatus.APPROVED
                                                ? 'עדכון הציון של הגשה מאושרת'
                                                : 'דריסת ציון בעת אישור (ריק = 100/מופחת לפי איחור)'
                                            }
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            <input
                                              type="number"
                                              min={0}
                                              max={100}
                                              value={
                                                gradeOverrides[submission.id]
                                                ?? (submission.status === SubmissionStatus.APPROVED && submission.grade != null
                                                  ? String(submission.grade)
                                                  : '')
                                              }
                                              onChange={(e) => setGradeOverrides(prev => ({ ...prev, [submission.id]: e.target.value }))}
                                              onClick={(e) => e.stopPropagation()}
                                              onFocus={(e) => e.stopPropagation()}
                                              placeholder="ציון"
                                              className="w-16 px-1.5 py-0.5 border border-slate-300 rounded text-[11px]"
                                            />
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                const raw = gradeOverrides[submission.id];
                                                const parsed = raw === '' || raw === undefined ? null : Number(raw);
                                                const isApproved = submission.status === SubmissionStatus.APPROVED;
                                                // For an approved submission an empty field means "no change"
                                                if (isApproved && parsed === null) return;
                                                updateSubmissionStatus(submission.id, SubmissionStatus.APPROVED, parsed);
                                              }}
                                              className={`px-2 py-0.5 rounded text-white text-[11px] font-medium ${
                                                submission.status === SubmissionStatus.APPROVED
                                                  ? 'bg-sky-600 hover:bg-sky-700'
                                                  : 'bg-emerald-600 hover:bg-emerald-700'
                                              }`}
                                            >
                                              {submission.status === SubmissionStatus.APPROVED ? 'עדכון ציון' : 'אישור'}
                                            </button>
                                          </span>
                                          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5l7 7-7 7" />
                                          </svg>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && !loading && (
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 flex-wrap gap-2">
              <span className="text-xs text-slate-500">
                מציג {((currentPage - 1) * PAGE_SIZE) + 1}–{Math.min(currentPage * PAGE_SIZE, totalCount)} מתוך {totalCount}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  הקודם
                </button>
                {(() => {
                  const pages: number[] = [];
                  const start = Math.max(1, currentPage - 2);
                  const end = Math.min(totalPages, start + 4);
                  for (let p = start; p <= end; p++) pages.push(p);
                  return (
                    <>
                      {start > 1 && <span className="px-1 text-slate-400">…</span>}
                      {pages.map(p => (
                        <button
                          key={p}
                          onClick={() => setCurrentPage(p)}
                          className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                            p === currentPage
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                      {end < totalPages && <span className="px-1 text-slate-400">…</span>}
                    </>
                  );
                })()}
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  הבא
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Submission Details Modal */}
      {selectedSubmission && (
        <SubmissionManager
          submission={selectedSubmission}
          onClose={() => setSelectedSubmission(null)}
          onStatusUpdate={updateSubmissionStatus}
        />
      )}

      {/* Toast Notifications */}
      {toast && (
        <AdminToast
          message={toast.message}
          type={toast.type}
          show={true}
          onClose={() => setToast(null)}
        />
      )}
    </AdminLayout>
  );
}