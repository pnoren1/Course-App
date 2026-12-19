/* eslint-disable @typescript-eslint/no-explicit-any -- fetch payload shapes stay loose */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { authenticatedFetch } from '@/lib/utils/api-helpers';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface GroupOption {
  id: string;
  name: string;
  organizationId: string | null;
}

interface OrganizationOption {
  id: string;
  name: string;
}

interface CatalogUnit {
  id: string | number;
  title: string;
  order?: number;
}

interface CatalogLesson {
  id: string | number;
  title: string;
  unit_id: string | number;
  order?: number;
}

interface CatalogAssignment {
  id: number;
  title: string;
  unit_id: number | string;
}

interface PlanPeriodDraft {
  localId: number;
  title: string;
  startsOn: string;
  endsOn: string;
  penaltyOverride: string; // '' → inherit plan default
  lessonIds: Set<string>;
  assignmentIds: Set<number>;
}

interface PlanData {
  periods: {
    id: string;
    title: string;
    orderIndex: number;
    startsOn: string;
    endsOn: string;
    latePenaltyPercent: number | null;
    lessonIds: string[];
    assignmentIds: number[];
  }[];
  latePenaltyPercent: number;
}

let nextLocalId = 1;

function emptyPeriod(): PlanPeriodDraft {
  const today = new Date();
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return {
    localId: nextLocalId++,
    title: '',
    startsOn: iso(today),
    endsOn: iso(today),
    penaltyOverride: '',
    lessonIds: new Set(),
    assignmentIds: new Set()
  };
}

function deadlineToIso(dayValue: string): string | null {
  if (!dayValue) return null;
  const [y, m, d] = dayValue.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999).toISOString();
}

function isoToDayValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function AdminLearningPlanManager() {
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [orgId, setOrgId] = useState<string>('');
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [groupId, setGroupId] = useState<string>('');
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [catalogUnits, setCatalogUnits] = useState<CatalogUnit[]>([]);
  const [catalogLessons, setCatalogLessons] = useState<CatalogLesson[]>([]);
  const [catalogAssignments, setCatalogAssignments] = useState<CatalogAssignment[]>([]);

  const [courseDeadline, setCourseDeadline] = useState<string>('');
  const [defaultPenalty, setDefaultPenalty] = useState<string>('10');
  const [periods, setPeriods] = useState<PlanPeriodDraft[]>([]);
  const [lessonSearch, setLessonSearch] = useState<string>('');

  // ── organizations + groups list (org filter precedes group choice) ────────
  useEffect(() => {
    const loadCatalogs = async () => {
      try {
        setLoadingOrgs(true);
        const [orgsResponse, groupsResponse] = await Promise.all([
          authenticatedFetch('/api/admin/organizations'),
          authenticatedFetch('/api/admin/groups')
        ]);

        if (!orgsResponse.ok) {
          const data = await orgsResponse.json().catch(() => ({ error: 'שגיאה' }));
          throw new Error(data.error || 'שגיאה בטעינת ארגונים');
        }
        if (!groupsResponse.ok) {
          const data = await groupsResponse.json().catch(() => ({ error: 'שגיאה' }));
          throw new Error(data.error || 'שגיאה בטעינת קבוצות');
        }

        const orgsData = await orgsResponse.json();
        const groupsData = await groupsResponse.json();

        const allGroups: GroupOption[] = (groupsData.groups ?? []).map((g: any) => ({
          id: g.id,
          name: g.name,
          organizationId: g.organization_id ?? null
        }));
        setGroups(allGroups);

        // Keep the organization dropdown to organizations that actually have
        // groups, so an org admin never sees foreign organizations.
        const orgIdsWithGroups = new Set(
          allGroups.map((g) => g.organizationId).filter((id): id is string => Boolean(id))
        );
        const namesById = new Map<string, string>(
          (Array.isArray(orgsData) ? orgsData : []).map((o: any) => [o.id, o.name])
        );
        const orgOptions: OrganizationOption[] = [...orgIdsWithGroups].map((id) => ({
          id,
          name: namesById.get(id) ?? id
        }));
        orgOptions.sort((a, b) => a.name.localeCompare(b.name, 'he'));
        setOrganizations(orgOptions);
      } catch (err: any) {
        setError(err.message || 'שגיאה בטעינת ארגונים וקבוצות');
      } finally {
        setLoadingOrgs(false);
      }
    };
    loadCatalogs();
  }, []);

  // ── groups visible after choosing an organization ────────────────────────
  const groupsForOrg = useMemo(
    () => (orgId ? groups.filter((g) => g.organizationId === orgId) : []),
    [groups, orgId]
  );

  // ── plan load on group selection ──────────────────────────────────────────
  const loadPlan = useCallback(async (selectedGroupId: string) => {
    if (!selectedGroupId) {
      setPeriods([]);
      setCourseDeadline('');
      return;
    }
    try {
      setLoadingPlan(true);
      setError(null);
      setValidationErrors([]);
      setSuccessMessage(null);

      const response = await authenticatedFetch(`/api/admin/learning-plans?group_id=${encodeURIComponent(selectedGroupId)}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({ error: 'שגיאה' }));
        throw new Error(data.error || 'שגיאה בטעינת התכנית');
      }
      const data = await response.json();

      setCatalogUnits(data.catalog?.units ?? []);
      setCatalogLessons(data.catalog?.lessons ?? []);
      setCatalogAssignments(data.catalog?.assignments ?? []);
      setCourseDeadline(isoToDayValue(data.group?.courseDeadline));

      const plan: PlanData | null = data.plan ?? null;
      if (plan) {
        setDefaultPenalty(String(plan.latePenaltyPercent ?? 10));
        setPeriods(
          (plan.periods ?? []).map((p) => ({
            localId: nextLocalId++,
            title: p.title,
            startsOn: p.startsOn,
            endsOn: p.endsOn,
            penaltyOverride: p.latePenaltyPercent === null || p.latePenaltyPercent === undefined ? '' : String(p.latePenaltyPercent),
            lessonIds: new Set(p.lessonIds ?? []),
            assignmentIds: new Set(p.assignmentIds ?? [])
          }))
        );
      } else {
        setDefaultPenalty('10');
        setPeriods([]);
      }
    } catch (err: any) {
      setError(err.message || 'שגיאה בטעינת התכנית');
    } finally {
      setLoadingPlan(false);
    }
  }, []);

  useEffect(() => {
    loadPlan(groupId);
  }, [groupId, loadPlan]);

  // ── helpers ───────────────────────────────────────────────────────────────
  const lessonsByUnit = useMemo(() => {
    const q = lessonSearch.trim().toLowerCase();
    const filtered = q
      ? catalogLessons.filter((l) => l.title.toLowerCase().includes(q))
      : catalogLessons;
    const grouped = new Map<string, CatalogLesson[]>();
    catalogUnits.forEach((u) => grouped.set(String(u.id), []));
    filtered.forEach((lesson) => {
      const key = String(lesson.unit_id);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(lesson);
    });
    return grouped;
  }, [catalogUnits, catalogLessons, lessonSearch]);

  // Assignments grouped into their unit's section (same layout as lessons);
  // assignments whose unit is not in the catalog fall into a trailing bucket.
  const assignmentsByUnit = useMemo(() => {
    const q = lessonSearch.trim().toLowerCase();
    const filtered = q
      ? catalogAssignments.filter((a) => a.title.toLowerCase().includes(q))
      : catalogAssignments;
    const grouped = new Map<string, CatalogAssignment[]>();
    catalogUnits.forEach((u) => grouped.set(String(u.id), []));
    const unmatched: CatalogAssignment[] = [];
    filtered.forEach((assignment) => {
      const key = String(assignment.unit_id ?? '');
      if (grouped.has(key)) grouped.get(key)!.push(assignment);
      else unmatched.push(assignment);
    });
    return { grouped, unmatched };
  }, [catalogUnits, catalogAssignments, lessonSearch]);

  const updatePeriod = (localId: number, patch: Partial<PlanPeriodDraft>) => {
    setPeriods((prev) => prev.map((p) => (p.localId === localId ? { ...p, ...patch } : p)));
  };

  const toggleLesson = (localId: number, lessonId: string) => {
    setPeriods((prev) =>
      prev.map((p) => {
        if (p.localId !== localId) return p;
        const next = new Set(p.lessonIds);
        if (next.has(lessonId)) next.delete(lessonId);
        else next.add(lessonId);
        return { ...p, lessonIds: next };
      })
    );
  };

  const toggleAssignment = (localId: number, assignmentId: number) => {
    setPeriods((prev) =>
      prev.map((p) => {
        if (p.localId !== localId) return p;
        const next = new Set(p.assignmentIds);
        if (next.has(assignmentId)) next.delete(assignmentId);
        else next.add(assignmentId);
        return { ...p, assignmentIds: next };
      })
    );
  };

  const savePlan = async () => {
    if (!groupId) return;
    try {
      setSaving(true);
      setError(null);
      setValidationErrors([]);
      setSuccessMessage(null);

      const payload = {
        groupId,
        courseDeadline: deadlineToIso(courseDeadline),
        latePenaltyPercent: Number(defaultPenalty || 0),
        periods: periods.map((p) => ({
          title: p.title,
          startsOn: p.startsOn,
          endsOn: p.endsOn,
          latePenaltyPercent: p.penaltyOverride === '' ? null : Number(p.penaltyOverride),
          lessonIds: [...p.lessonIds],
          assignmentIds: [...p.assignmentIds]
        }))
      };

      const response = await authenticatedFetch('/api/admin/learning-plans', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          setValidationErrors(data.errors);
        }
        throw new Error(data.error || 'שמירת התכנית נכשלה');
      }

      setSuccessMessage('התכנית נשמרה בהצלחה');
      await loadPlan(groupId);
    } catch (err: any) {
      setError(err.message || 'שמירת התכנית נכשלה');
    } finally {
      setSaving(false);
    }
  };

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* Organization → Group selectors */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-56">
            <label className="block text-sm font-medium text-slate-700 mb-1">ארגון</label>
            <select
              value={orgId}
              onChange={(e) => {
                setOrgId(e.target.value);
                setGroupId('');
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
              disabled={loadingOrgs}
            >
              <option value="">{loadingOrgs ? 'טוען ארגונים...' : 'בחרי ארגון'}</option>
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-56">
            <label className="block text-sm font-medium text-slate-700 mb-1">קבוצה</label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
              disabled={loadingOrgs || !orgId}
            >
              <option value="">
                {!orgId ? 'קודם בחרי ארגון' : loadingOrgs ? 'טוען קבוצות...' : 'בחרי קבוצה'}
              </option>
              {groupsForOrg.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-48">
            <label className="block text-sm font-medium text-slate-700 mb-1">מועד אחרון להגשות (סוף הקורס)</label>
            <input
              type="date"
              value={courseDeadline}
              onChange={(e) => setCourseDeadline(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">אחרי תאריך זה הגשות חסומות לכל חברות הקבוצה.</p>
          </div>

          <div className="w-40">
            <label className="block text-sm font-medium text-slate-700 mb-1">עונש איחור (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={defaultPenalty}
              onChange={(e) => setDefaultPenalty(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">ברירת מחדל לכל הפרקים; אפשר לדרוס לכל פרק.</p>
          </div>
        </div>
      </div>

      {(loadingPlan || saving) && (
        <div className="text-sm text-slate-500">{saving ? 'שומר את התכנית...' : 'טוען תכנית...'}</div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {validationErrors.length > 0 && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3">
          <p className="text-sm font-medium text-orange-800 mb-1">בעיות בתכנית:</p>
          <ul className="list-disc pr-5 text-sm text-orange-700 space-y-1">
            {validationErrors.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {successMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {successMessage}
        </div>
      )}

      {groupId && !loadingPlan && (
        <>
          {/* Periods */}
          <div className="space-y-4">
            {periods.map((period, index) => (
              <div key={period.localId} className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex flex-wrap items-end gap-3 mb-4">
                  <div className="w-14 text-center">
                    <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-indigo-50 text-indigo-700 text-sm font-semibold">
                      {index + 1}
                    </span>
                  </div>
                  <div className="flex-1 min-w-48">
                    <label className="block text-xs font-medium text-slate-600 mb-1">כותרת הפרק</label>
                    <input
                      value={period.title}
                      onChange={(e) => updatePeriod(period.localId, { title: e.target.value })}
                      placeholder="למשל: IAM – ניהול משתמשים והרשאות"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">מתחיל</label>
                    <input
                      type="date"
                      value={period.startsOn}
                      onChange={(e) => updatePeriod(period.localId, { startsOn: e.target.value })}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">מסתיים (דד־ליין הגשה)</label>
                    <input
                      type="date"
                      value={period.endsOn}
                      onChange={(e) => updatePeriod(period.localId, { endsOn: e.target.value })}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="w-36">
                    <label className="block text-xs font-medium text-slate-600 mb-1">עונש איחור (ריק = ברירת מחדל)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={period.penaltyOverride}
                      onChange={(e) => updatePeriod(period.localId, { penaltyOverride: e.target.value })}
                      placeholder={defaultPenalty}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    onClick={() => setPeriods((prev) => prev.filter((p) => p.localId !== period.localId))}
                    className="text-sm text-red-600 hover:text-red-800"
                  >
                    מחיקת פרק
                  </button>
                </div>

                {/* Content picker — units contain both lessons and their assignments */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-slate-600">תכני הפרק — שיעורים ומטלות לפי יחידה (ניתן לפצל יחידה בין כמה פרקים)</p>
                    <input
                      value={lessonSearch}
                      onChange={(e) => setLessonSearch(e.target.value)}
                      placeholder="חיפוש שיעור או מטלה..."
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                    {catalogUnits.map((unit) => {
                      const unitLessons = lessonsByUnit.get(String(unit.id)) ?? [];
                      const unitAssignments = assignmentsByUnit.grouped.get(String(unit.id)) ?? [];
                      const hasContent = unitLessons.length > 0 || unitAssignments.length > 0;
                      if (!hasContent && lessonSearch.trim()) return null;
                      return (
                        <div key={String(unit.id)} className="p-3">
                          <p className="text-xs font-semibold text-slate-700 mb-2">
                            יחידה {unit.order ?? ''} — {unit.title}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {unitLessons.map((lesson) => {
                              const checked = period.lessonIds.has(String(lesson.id));
                              return (
                                <button
                                  key={String(lesson.id)}
                                  type="button"
                                  onClick={() => toggleLesson(period.localId, String(lesson.id))}
                                  className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                                    checked
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  {checked ? '✓ ' : ''}
                                  {lesson.title}
                                </button>
                              );
                            })}
                            {unitAssignments.map((assignment) => {
                              const checked = period.assignmentIds.has(assignment.id);
                              return (
                                <button
                                  key={`a-${assignment.id}`}
                                  type="button"
                                  onClick={() => toggleAssignment(period.localId, assignment.id)}
                                  className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                                    checked
                                      ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                      : 'border-indigo-200 bg-indigo-50/40 text-indigo-700 hover:bg-indigo-50'
                                  }`}
                                >
                                  {checked ? '✓ ' : ''}
                                  מטלה: {assignment.title}
                                </button>
                              );
                            })}
                            {!hasContent && (
                              <span className="text-xs text-slate-400">אין שיעורים ומטלות ביחידה זו</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {assignmentsByUnit.unmatched.length > 0 && (
                      <div className="p-3">
                        <p className="text-xs font-semibold text-slate-700 mb-2">מטלות ללא יחידה</p>
                        <div className="flex flex-wrap gap-1.5">
                          {assignmentsByUnit.unmatched.map((assignment) => {
                            const checked = period.assignmentIds.has(assignment.id);
                            return (
                              <button
                                key={`u-${assignment.id}`}
                                type="button"
                                onClick={() => toggleAssignment(period.localId, assignment.id)}
                                className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                                  checked
                                    ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                    : 'border-indigo-200 bg-indigo-50/40 text-indigo-700 hover:bg-indigo-50'
                                }`}
                              >
                                {checked ? '✓ ' : ''}
                                מטלה: {assignment.title}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {catalogAssignments.length === 0 && catalogLessons.length === 0 && (
                      <div className="p-3">
                        <span className="text-xs text-slate-400">אין שיעורים ומטלות בקורס</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}

            <div className="flex items-center gap-3">
              <button
                onClick={() => setPeriods((prev) => [...prev, emptyPeriod()])}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
              >
                + הוספת פרק זמן
              </button>
              <button
                onClick={savePlan}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-50"
              >
                שמירת התכנית
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
