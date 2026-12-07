"use client";

import { useRef, useState } from "react";
import MarkdownContent from "@/app/components/MarkdownContent";
import { LessonType, getLessonTypeLabel, type LessonTypeValue } from "@/lib/types/lesson-type";
import type { BaseUnit } from "@/app/course/types";

export interface LessonFormValues {
  unit_id: string;
  title: string;
  order: number;
  lesson_type: LessonTypeValue;
  embedUrl: string;
  content: string;
  description: string;
  duration: string;
  is_lab: boolean;
}

interface Props {
  units: BaseUnit[];
  initialValues: LessonFormValues;
  isEditing: boolean;
  /** סוג השיעור כפי שהוא שמור כרגע ב-DB (לאזהרה על עריכת שיעור וידאו קיים) */
  originalType?: LessonTypeValue;
  saving: boolean;
  /** ערך order לשיעור שנכנס לסוף יחידה (הסדר בתוך היחידה משתנה בחצים ברשימה) */
  getNextOrder: (unitId: string) => number;
  onSubmit: (values: LessonFormValues) => void;
  onCancel: () => void;
}

const inputClass =
  "w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500";

type ToolbarAction = { label: string; title: string; before: string; after?: string; placeholder: string; linePrefix?: boolean };

const TOOLBAR: ToolbarAction[] = [
  { label: "H2", title: "כותרת", before: "## ", placeholder: "כותרת", linePrefix: true },
  { label: "H3", title: "כותרת משנה", before: "### ", placeholder: "כותרת משנה", linePrefix: true },
  { label: "B", title: "מודגש", before: "**", after: "**", placeholder: "טקסט מודגש" },
  { label: "•", title: "רשימה", before: "- ", placeholder: "פריט", linePrefix: true },
  { label: "1.", title: "רשימה ממוספרת", before: "1. ", placeholder: "פריט", linePrefix: true },
  { label: "🔗", title: "קישור", before: "[", after: "](https://)", placeholder: "טקסט הקישור" },
  { label: "</>", title: "קוד", before: "`", after: "`", placeholder: "code" },
  { label: "❝", title: "הערה מודגשת", before: "> ", placeholder: "שימו לב:", linePrefix: true },
];

export default function AdminLessonForm({ units, initialValues, isEditing, originalType, saving, getNextOrder, onSubmit, onCancel }: Props) {
  const [values, setValues] = useState<LessonFormValues>(initialValues);
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isText = values.lesson_type === LessonType.TEXT;
  const set = <K extends keyof LessonFormValues>(key: K, value: LessonFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const applyToolbar = (action: ToolbarAction) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const { selectionStart: start, selectionEnd: end } = ta;
    const text = values.content;
    const selected = text.slice(start, end) || action.placeholder;
    // תחילית שורה (כותרת/רשימה) - מוסיפים ירידת שורה אם לא בתחילת שורה
    const needsNewline = action.linePrefix && start > 0 && text[start - 1] !== "\n";
    const insert = `${needsNewline ? "\n" : ""}${action.before}${selected}${action.after ?? ""}`;
    const next = text.slice(0, start) + insert + text.slice(end);
    set("content", next);
    requestAnimationFrame(() => {
      ta.focus();
      const selStart = start + (needsNewline ? 1 : 0) + action.before.length;
      ta.setSelectionRange(selStart, selStart + selected.length);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(values);
  };

  return (
    <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
      <h4 className="font-medium text-slate-900 mb-4">{isEditing ? "עריכת שיעור" : "יצירת שיעור חדש"}</h4>

      {isEditing && originalType === LessonType.VIDEO && (
        <div className="mb-4 bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
          שימו לב: זהו שיעור וידאו קיים. שינויים נשמרים ישירות במסד הנתונים ויוצגו מיד לכל הסטודנטים.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="lesson-unit" className="block text-sm font-medium text-slate-700 mb-1">יחידה *</label>
            <select
              id="lesson-unit"
              value={values.unit_id}
              onChange={(e) => {
                const unitId = e.target.value;
                // מעבר ליחידה אחרת - השיעור נכנס לסוף היחידה החדשה; חזרה ליחידה המקורית - שומר על המיקום
                setValues((prev) => ({
                  ...prev,
                  unit_id: unitId,
                  order: unitId === initialValues.unit_id ? initialValues.order : getNextOrder(unitId),
                }));
              }}
              className={inputClass}
              required
            >
              <option value="">בחר יחידה</option>
              {units.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.order}. {u.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lesson-type" className="block text-sm font-medium text-slate-700 mb-1">סוג שיעור *</label>
            <select
              id="lesson-type"
              value={values.lesson_type}
              onChange={(e) => set("lesson_type", e.target.value as LessonTypeValue)}
              className={inputClass}
            >
              <option value={LessonType.VIDEO}>{getLessonTypeLabel(LessonType.VIDEO)}</option>
              <option value={LessonType.TEXT}>{getLessonTypeLabel(LessonType.TEXT)}</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="lesson-title" className="block text-sm font-medium text-slate-700 mb-1">כותרת השיעור *</label>
            <input
              id="lesson-title"
              type="text"
              value={values.title}
              onChange={(e) => set("title", e.target.value)}
              className={inputClass}
              placeholder="הזן כותרת לשיעור"
              required
            />
          </div>
          <div>
            <label htmlFor="lesson-duration" className="block text-sm font-medium text-slate-700 mb-1">
              {isText ? "זמן קריאה (אופציונלי)" : "משך"}
            </label>
            <input
              id="lesson-duration"
              type="text"
              dir="ltr"
              value={values.duration}
              onChange={(e) => set("duration", e.target.value)}
              className={inputClass}
              placeholder={isText ? "5 דקות" : "00:12:30"}
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={values.is_lab} onChange={(e) => set("is_lab", e.target.checked)} />
              מעבדה (LAB)
            </label>
          </div>
        </div>

        {!isText && (
          <div>
            <label htmlFor="lesson-embed" className="block text-sm font-medium text-slate-700 mb-1">קישור לסרטון (embed) *</label>
            <input
              id="lesson-embed"
              type="url"
              dir="ltr"
              value={values.embedUrl}
              onChange={(e) => set("embedUrl", e.target.value)}
              className={inputClass}
              placeholder="https://..."
            />
          </div>
        )}

        {isText && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="lesson-content" className="block text-sm font-medium text-slate-700">תוכן השיעור (Markdown) *</label>
              <div className="flex md:hidden rounded-lg border border-slate-300 overflow-hidden text-xs">
                <button type="button" onClick={() => setMobileTab("edit")} className={`px-3 py-1 ${mobileTab === "edit" ? "bg-slate-200 font-medium" : "bg-white"}`}>עריכה</button>
                <button type="button" onClick={() => setMobileTab("preview")} className={`px-3 py-1 ${mobileTab === "preview" ? "bg-slate-200 font-medium" : "bg-white"}`}>תצוגה מקדימה</button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={mobileTab === "preview" ? "hidden md:block" : ""}>
                <div className="flex flex-wrap gap-1 mb-2">
                  {TOOLBAR.map((a) => (
                    <button
                      key={a.title}
                      type="button"
                      title={a.title}
                      onClick={() => applyToolbar(a)}
                      className="min-w-8 px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded hover:bg-slate-100"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                <textarea
                  id="lesson-content"
                  ref={textareaRef}
                  dir="auto"
                  value={values.content}
                  onChange={(e) => set("content", e.target.value)}
                  rows={20}
                  className={`${inputClass} font-mono text-sm leading-6`}
                  placeholder={"## כותרת\n\nטקסט חופשי...\n\n- פריט ברשימה\n- **טקסט מודגש**\n\n| עמודה | עמודה |\n|---|---|\n| ערך | ערך |"}
                />
                <p className="text-xs text-slate-500 mt-1">
                  נתמך: כותרות (##), רשימות (- / 1.), **מודגש**, קישורים, טבלאות, `קוד`, הערות (&gt;) ותמונות לפי קישור ![תיאור](https://...).
                </p>
              </div>

              <div className={mobileTab === "edit" ? "hidden md:block" : ""}>
                <div className="text-xs font-medium text-slate-500 mb-2 md:h-[30px] md:flex md:items-end">תצוגה מקדימה – כפי שהסטודנט יראה</div>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 min-h-[200px] max-h-[520px] overflow-y-auto">
                  {values.content.trim() ? (
                    <MarkdownContent content={values.content} />
                  ) : (
                    <p className="text-sm text-slate-400">התוכן יוצג כאן</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="lesson-description" className="block text-sm font-medium text-slate-700 mb-1">
            {isText ? "תיאור קצר (אופציונלי)" : "תיאור השיעור"}
          </label>
          <textarea
            id="lesson-description"
            value={values.description}
            onChange={(e) => set("description", e.target.value)}
            rows={3}
            className={inputClass}
          />
        </div>

        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={onCancel} className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors">
            ביטול
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-green-400 text-white rounded-lg font-medium transition-colors"
          >
            {saving ? "שומר..." : isEditing ? "עדכן שיעור" : "צור שיעור"}
          </button>
        </div>
      </form>
    </div>
  );
}
