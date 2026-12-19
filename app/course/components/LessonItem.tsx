"use client";

import React from "react";
import type { Lesson } from "../types";
import LessonPanel from "./LessonPanel";
import { LessonType } from "@/lib/types/lesson-type";

type Props = {
  lesson: Lesson;
  unitId: number | string;
  isOpen: boolean;
  isLocked: boolean;
  duration: string;
  onToggleLesson: (next: number | null) => void;
  onSetOpenUnit: (id: number | string) => void;
  userId?: string;
  isWatched?: boolean;
  onViewed?: () => void;
  /** "מפגש N" label from the group learning plan */
  meetingLabel?: string | null;
};

export default function LessonItem({
  lesson,
  unitId,
  isOpen,
  isLocked,
  duration,
  onToggleLesson,
  onSetOpenUnit,
  userId,
  isWatched = false,
  onViewed,
  meetingLabel,
}: Props) {
  const isText = lesson.lessonType === LessonType.TEXT;

  const handleClick = () => {
    if (isLocked) return;
    onToggleLesson(isOpen ? null : lesson.id);
    onSetOpenUnit(unitId);
  };

  const handleKeyDown: React.KeyboardEventHandler = (e) => {
    if ((e.key === "Enter" || e.key === " ") && !isLocked) {
      e.preventDefault();
      onToggleLesson(isOpen ? null : lesson.id);
      onSetOpenUnit(unitId);
    }
  };

  const isDone = isWatched && !isLocked;

  return (
    <li key={lesson.id} className={`px-5 sm:px-6 py-4 transition-colors duration-200 ${
      isOpen ? "bg-white" : "hover:bg-slate-50/70"
    }`}>
      <div className="flex items-center justify-between gap-4">
        <div
          className={`flex items-center gap-4 min-w-0 flex-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${
            isLocked ? "cursor-not-allowed" : "cursor-pointer"
          }`}
          role="button"
          tabIndex={0}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          aria-expanded={isOpen}
          aria-controls={`lesson-panel-${lesson.id}`}
        >
          <div
            className={`flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-full text-xs font-semibold transition-colors duration-200 ${
              isLocked
                ? "bg-slate-100 text-slate-400"
                : isDone
                  ? "bg-emerald-500 text-white"
                  : isOpen
                    ? lesson.is_lab
                      ? "bg-orange-500 text-white"
                      : "bg-indigo-600 text-white"
                    : lesson.is_lab
                      ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                      : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100"
            }`}
            title={isDone ? (isText ? "נקרא" : "נצפה") : undefined}
          >
            {isDone ? (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={3} aria-label={isText ? "שיעור נקרא" : "שיעור נצפה"} role="img">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <span aria-hidden>{lesson.displayNumber ?? lesson.order}</span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`text-[15px] font-medium leading-snug ${
                isLocked ? "text-slate-400" : isOpen ? "text-slate-900 font-semibold" : "text-slate-800"
              }`}>
                {isDone && <span className="sr-only">{lesson.displayNumber ?? lesson.order}. </span>}
                {lesson.title}
              </h3>
              {isText && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 rounded-full text-[11px] font-medium">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                  </svg>
                  קריאה
                </span>
              )}
              {lesson.is_lab && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-50 text-orange-700 ring-1 ring-orange-200 rounded-full text-[11px] font-medium">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.78 0-2.678-2.153-1.415-3.414l5-5A2 2 0 009 9.586V5L8 4z" />
                  </svg>
                  LAB
                </span>
              )}
              {meetingLabel && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 rounded-full text-[11px] font-medium">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M6 21h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  {meetingLabel}
                </span>
              )}
            </div>
            {(!isText || lesson.duration) && (
              <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                <svg className="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {isText ? "זמן קריאה" : "משך"}: <span className="font-medium tabular-nums">{duration}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex-shrink-0">
          {isLocked ? (
            <div className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 font-medium">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span>נעול</span>
            </div>
          ) : (
            <button
              onClick={handleClick}
              className={`inline-flex items-center justify-center w-9 h-9 rounded-full transition-all duration-200 ${
                isOpen
                  ? lesson.is_lab
                    ? "bg-orange-50 text-orange-600 rotate-180"
                    : "bg-indigo-50 text-indigo-600 rotate-180"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              }`}
              aria-label={isOpen ? "סגור שיעור" : "פתח שיעור"}
              aria-expanded={isOpen}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div id={`lesson-panel-${lesson.id}`}>
          <LessonPanel lesson={lesson} isOpen={isOpen} userId={userId} onVideoWatched={onViewed} />
        </div>
      )}
    </li>
  );
}
