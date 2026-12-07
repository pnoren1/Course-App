"use client";

import { useEffect, useState } from "react";
import AdminLayout from "@/app/components/AdminLayout";
import AdminToast from "@/app/components/AdminToast";
import AdminLessonForm, { type LessonFormValues } from "@/app/components/AdminLessonForm";
import { rlsSupabase } from "@/lib/supabase";
import { authenticatedFetchJson } from "@/lib/utils/api-helpers";
import { useToast } from "@/lib/hooks/useToast";
import type { BaseUnit } from "@/app/course/types";
import type { AdminLesson } from "@/lib/services/lessonService";
import { LessonType, getLessonTypeLabel, getLessonTypeStyle } from "@/lib/types/lesson-type";
import { compareLessons, computeLessonNumbers } from "@/lib/utils/lesson-numbering";

const pageIcon = (
  <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
);

type FormState =
  | { mode: "closed" }
  | { mode: "create"; initial: LessonFormValues }
  | { mode: "edit"; lesson: AdminLesson; initial: LessonFormValues };

const toFormValues = (l: AdminLesson): LessonFormValues => ({
  unit_id: String(l.unit_id),
  title: l.title,
  order: l.order,
  lesson_type: l.lesson_type,
  embedUrl: l.embedUrl || "",
  content: l.content || "",
  description: l.description || "",
  duration: l.duration || "",
  is_lab: !!l.is_lab,
});

export default function LessonsManagementPage() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [units, setUnits] = useState<BaseUnit[]>([]);
  const [lessons, setLessons] = useState<AdminLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>({ mode: "closed" });
  const [movingId, setMovingId] = useState<string | null>(null);
  const { toast, showSuccess, showError, hideToast } = useToast();

  useEffect(() => {
    (async () => {
      try {
        const { isAdmin: adminStatus } = await rlsSupabase.isAdmin();
        setIsAdmin(!!adminStatus);
      } catch {
        setIsAdmin(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (isAdmin) loadData();
  }, [isAdmin]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [{ data: unitsData, error: unitsError }, lessonsRes] = await Promise.all([
        rlsSupabase.raw.from("units").select("*").order("order", { ascending: true }),
        authenticatedFetchJson<{ lessons: AdminLesson[] }>("/api/admin/lessons"),
      ]);
      if (unitsError) throw unitsError;
      if (lessonsRes.error) throw new Error(lessonsRes.error);
      setUnits((unitsData as BaseUnit[]) || []);
      setLessons(lessonsRes.data?.lessons || []);
    } catch (error) {
      console.error("Error loading lessons:", error);
      showError("שגיאה בטעינת השיעורים");
    } finally {
      setLoading(false);
    }
  };

  const lessonsOfUnit = (unitId: BaseUnit["id"]) =>
    lessons.filter((l) => String(l.unit_id) === String(unitId)).sort(compareLessons);

  // המספר שמוצג לסטודנטים - מחושב (רץ לאורך כל הקורס), לא נשמר ב-DB
  const lessonNumbers = computeLessonNumbers(units, lessons);

  const handleMove = async (lesson: AdminLesson, direction: "up" | "down") => {
    setMovingId(lesson.id);
    try {
      const { error } = await authenticatedFetchJson(`/api/admin/lessons/${lesson.id}/move`, {
        method: "POST",
        body: JSON.stringify({ direction }),
      });
      if (error) {
        showError(error);
        return;
      }
      await loadData();
    } finally {
      setMovingId(null);
    }
  };

  // order של שיעור שנכנס לסוף היחידה. לא משפיע על שיעורים אחרים - המספור לתצוגה מחושב
  const getNextOrder = (unitId: BaseUnit["id"]) => {
    const unitLessons = lessonsOfUnit(unitId);
    return unitLessons.length > 0 ? Math.max(...unitLessons.map((l) => l.order)) + 1 : 1;
  };

  const openCreate = (unitId: BaseUnit["id"]) => {
    const nextOrder = getNextOrder(unitId);
    setForm({
      mode: "create",
      initial: {
        unit_id: String(unitId),
        title: "",
        order: nextOrder,
        lesson_type: LessonType.TEXT,
        embedUrl: "",
        content: "",
        description: "",
        duration: "",
        is_lab: false,
      },
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openEdit = (lesson: AdminLesson) => {
    setForm({ mode: "edit", lesson, initial: toFormValues(lesson) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (values: LessonFormValues) => {
    if (form.mode === "closed") return;
    setSaving(true);
    try {
      const isEdit = form.mode === "edit";
      const url = isEdit ? `/api/admin/lessons/${form.lesson.id}` : "/api/admin/lessons";
      const { error } = await authenticatedFetchJson(url, {
        method: isEdit ? "PATCH" : "POST",
        body: JSON.stringify(values),
      });
      if (error) {
        showError(error);
        return;
      }
      showSuccess(isEdit ? "השיעור עודכן בהצלחה" : "השיעור נוצר בהצלחה");
      setForm({ mode: "closed" });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (lesson: AdminLesson) => {
    const warning =
      lesson.lesson_type === LessonType.VIDEO
        ? `האם למחוק את שיעור הווידאו "${lesson.title}"?\nהשיעור יוסר מיד מהקורס עבור כל הסטודנטים.`
        : `האם למחוק את השיעור "${lesson.title}"?`;
    if (!confirm(warning)) return;

    const { error } = await authenticatedFetchJson(`/api/admin/lessons/${lesson.id}`, { method: "DELETE" });
    if (error) {
      showError(error);
      return;
    }
    showSuccess("השיעור נמחק");
    if (form.mode === "edit" && form.lesson.id === lesson.id) setForm({ mode: "closed" });
    await loadData();
  };

  const layoutProps = { title: "ניהול שיעורים", description: "יצירה ועריכה של שיעורי וידאו ושיעורי קריאה", icon: pageIcon };

  if (isAdmin === false) {
    return (
      <AdminLayout {...layoutProps}>
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <span className="font-medium text-red-700">אין הרשאה</span>
          <p className="text-sm text-red-600 mt-1">רק מנהלי מערכת יכולים לנהל שיעורים.</p>
        </div>
      </AdminLayout>
    );
  }

  if (isAdmin === null || loading) {
    return (
      <AdminLayout {...layoutProps}>
        <div className="flex items-center justify-center py-12 text-sm font-medium text-slate-600">טוען שיעורים...</div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout {...layoutProps}>
      <div className="space-y-6">
        <p className="text-sm text-slate-600">
          {lessons.length} שיעורים ב-{units.length} יחידות • שינויים נשמרים ישירות ומוצגים מיד לסטודנטים
        </p>

        {form.mode !== "closed" && (
          <AdminLessonForm
            key={form.mode === "edit" ? `edit-${form.lesson.id}` : `create-${form.initial.unit_id}-${form.initial.order}`}
            units={units}
            initialValues={form.initial}
            isEditing={form.mode === "edit"}
            originalType={form.mode === "edit" ? form.lesson.lesson_type : undefined}
            saving={saving}
            getNextOrder={getNextOrder}
            onSubmit={handleSubmit}
            onCancel={() => setForm({ mode: "closed" })}
          />
        )}

        {units.map((unit) => {
          const unitLessons = lessonsOfUnit(unit.id);
          return (
            <div key={unit.id} className="bg-white border border-slate-200 rounded-lg">
              <div className="flex items-center justify-between p-4 border-b border-slate-200">
                <h3 className="font-semibold text-slate-900">
                  {unit.order}. {unit.title}
                  <span className="text-sm font-normal text-slate-500"> • {unitLessons.length} שיעורים</span>
                </h3>
                <button
                  onClick={() => openCreate(unit.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  + שיעור חדש
                </button>
              </div>

              {unitLessons.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">אין שיעורים ביחידה זו</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {unitLessons.map((lesson, index) => (
                    <li key={lesson.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="inline-flex items-center justify-center w-7 h-7 bg-slate-100 rounded-lg text-xs font-medium text-slate-600 flex-shrink-0">
                          {lessonNumbers.get(String(lesson.id))}
                        </span>
                        <span className="text-sm text-slate-900 truncate">{lesson.title}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-md border flex-shrink-0 ${getLessonTypeStyle(lesson.lesson_type)}`}>
                          {getLessonTypeLabel(lesson.lesson_type)}
                        </span>
                        {lesson.is_lab && (
                          <span className="text-xs px-2 py-0.5 rounded-md border bg-orange-50 text-orange-700 border-orange-200 flex-shrink-0">LAB</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className="flex flex-col">
                          <button
                            onClick={() => handleMove(lesson, "up")}
                            disabled={index === 0 || movingId !== null}
                            title="הזז למעלה"
                            aria-label="הזז למעלה"
                            className="px-1.5 leading-none text-slate-500 hover:text-slate-900 disabled:opacity-25 disabled:cursor-not-allowed"
                          >
                            ▲
                          </button>
                          <button
                            onClick={() => handleMove(lesson, "down")}
                            disabled={index === unitLessons.length - 1 || movingId !== null}
                            title="הזז למטה"
                            aria-label="הזז למטה"
                            className="px-1.5 leading-none text-slate-500 hover:text-slate-900 disabled:opacity-25 disabled:cursor-not-allowed"
                          >
                            ▼
                          </button>
                        </div>
                        <button
                          onClick={() => openEdit(lesson)}
                          className="px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
                        >
                          עריכה
                        </button>
                        <button
                          onClick={() => handleDelete(lesson)}
                          className="px-3 py-1.5 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                        >
                          מחיקה
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <AdminToast message={toast.message} type={toast.type} show={toast.show} onClose={hideToast} />
    </AdminLayout>
  );
}
