"use client";

import React, { useState, useEffect } from "react";
import type { Unit } from "../types";
import { AssignmentSubmission } from "../../../lib/types/assignment";
import { VideoView } from "../../../lib/types/videoView";
import LessonItem from "./LessonItem";
import FeedbackButton from "@/app/components/FeedbackButton";
import dynamic from "next/dynamic";

// Use dynamic import to avoid potential issues
const AssignmentDisplay = dynamic(() => import("./AssignmentDisplay"), {
  loading: () => (
    <div className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm">
      <div className="animate-pulse">
        <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
        <div className="h-3 bg-gray-200 rounded w-1/2 mb-4"></div>
        <div className="h-20 bg-gray-200 rounded"></div>
      </div>
    </div>
  ),
  ssr: false
});

type Props = {
  unit: Unit;
  unitOpen: boolean;
  onToggleUnit: (next: number | string | null) => void;
  openLesson: number | null;
  setOpenLesson: (id: number | null) => void;
  setOpenUnit: (id: number | string | null) => void;
  userId?: string;
  userSubmissions?: Map<number, any>;
  onRefreshSubmissions?: () => Promise<void>;
  watchedLessons?: VideoView[];
  onLessonViewed?: (lessonId: number | string) => void;
  isDeadlinePassed?: boolean;
  /** Learning-plan context maps (string-keyed) built on the course page */
  planInfo?: {
    meetingByAssignmentId?: Record<string, { orderIndex: number }>;
    meetingByLessonId?: Record<string, { orderIndex: number }>;
    assignmentDeadlines?: Record<string, string>;
    assignmentPenalties?: Record<string, number>;
    courseDeadlineIso?: string | null;
  };
};

export default function UnitSection({ 
  unit, 
  unitOpen, 
  onToggleUnit, 
  openLesson, 
  setOpenLesson, 
  setOpenUnit,
  userId,
  userSubmissions: propUserSubmissions,
  onRefreshSubmissions,
  watchedLessons = [],
  onLessonViewed,
  isDeadlinePassed = false,
  planInfo
}: Props) {
  
  const [userSubmissions, setUserSubmissions] = useState<Map<number, AssignmentSubmission>>(propUserSubmissions || new Map());
  const [loadingAssignments, setLoadingAssignments] = useState(false);

  // Update local submissions when props change
  useEffect(() => {
    if (propUserSubmissions) {
      setUserSubmissions(propUserSubmissions);
    }
  }, [propUserSubmissions]);

  const handleSubmissionComplete = async (submission: AssignmentSubmission) => {
    // Update the submissions map
    setUserSubmissions(prev => new Map(prev.set(submission.assignment_id, submission)));
    
    // Also refresh the parent component's submissions
    if (onRefreshSubmissions) {
      await onRefreshSubmissions();
    }
  };

  // Helper function to check if a lesson is watched
  const isLessonWatched = (lessonId: number): boolean => {
    return watchedLessons.some(view => view.lesson_id === String(lessonId));
  };

  // Calculate total duration for the unit
  const calculateTotalDuration = (lessons: Unit['lessons']) => {
    let totalSeconds = 0;
    
    lessons.forEach(lesson => {
      if (lesson.duration && lesson.duration !== "—") {
        // Parse duration string in hh:mm:ss format
        const duration = lesson.duration.trim();
        const parts = duration.split(':');
        
        if (parts.length === 3) {
          const hours = parseInt(parts[0]) || 0;
          const minutes = parseInt(parts[1]) || 0;
          const seconds = parseInt(parts[2]) || 0;
          
          totalSeconds += (hours * 3600) + (minutes * 60) + seconds;
        }
      }
    });
    
    if (totalSeconds === 0) return "—";
    
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    
    if (hours > 0) {
      return minutes > 0 ? `${hours}:${minutes.toString().padStart(2, '0')} שעות` : `${hours} שעות`;
    }
    return `${minutes} דקות`;
  };

  const totalDuration = calculateTotalDuration(unit.lessons);

  const toggle = () => onToggleUnit(unitOpen ? null : unit.id);

  return (
    <section
      key={unit.id}
      className={`bg-white rounded-2xl border overflow-hidden transition-shadow duration-200 ${
        unitOpen ? "border-slate-300 shadow-md" : "border-slate-200 shadow-sm hover:shadow"
      }`}
      aria-labelledby={`unit-${unit.id}-title`}
    >
      <div
        className={`flex items-center justify-between gap-4 p-5 sm:p-6 cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-300 ${
          unitOpen ? "bg-slate-50/80 border-b border-slate-200" : "hover:bg-slate-50/60"
        }`}
        role="button"
        tabIndex={0}
        aria-expanded={unitOpen}
        aria-controls={`unit-${unit.id}-panel`}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <div className="flex items-start gap-4 min-w-0">
          <div className={`flex-shrink-0 flex items-center justify-center w-14 h-10 rounded-xl text-sm font-semibold transition-colors duration-200 ${
            unitOpen
              ? "bg-indigo-600 text-white"
              : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100"
          }`}>
            יח׳ {unit.order}
          </div>

          <div className="min-w-0">
            <h2 id={`unit-${unit.id}-title`} className="text-lg font-semibold text-slate-900 leading-snug">
              {unit.title}
            </h2>
            {unit.description && (
              <p className="mt-1 text-sm text-slate-600 leading-relaxed max-w-2xl whitespace-pre-line">
                {unit.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                {unit.lessons.length} שיעורים
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {totalDuration}
              </span>
              {/* Assignment indicator */}
              {unit.assignments && unit.assignments.length > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  {unit.assignments.length} מטלות
                </span>
              )}
            </div>
          </div>
        </div>

        <span
          className={`flex-shrink-0 inline-flex items-center justify-center w-9 h-9 rounded-full transition-all duration-200 ${
            unitOpen ? "bg-indigo-50 text-indigo-600 rotate-180" : "text-slate-400"
          }`}
          aria-hidden
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </span>
      </div>

      {unitOpen && (
        <div id={`unit-${unit.id}-panel`} >
          {/* Lessons */}
          <ol className="divide-y divide-slate-100">
            {unit.lessons.map((lesson) => {
              const isLocked = lesson.locked ?? true;
              const duration = lesson.duration ?? "—";
              const isOpen = openLesson === lesson.id;
              const isWatched = isLessonWatched(lesson.id);

              return (
                <LessonItem
                  key={lesson.id}
                  lesson={lesson}
                  unitId={unit.id}
                  isOpen={isOpen}
                  isLocked={isLocked}
                  duration={duration}
                  onToggleLesson={(next) => setOpenLesson(next)}
                  onSetOpenUnit={(id) => setOpenUnit(id)}
                  userId={userId}
                  isWatched={isWatched}
                  onViewed={() => onLessonViewed?.(lesson.id)}
                  meetingLabel={
                    planInfo?.meetingByLessonId?.[String(lesson.id)]
                      ? `מפגש ${planInfo.meetingByLessonId[String(lesson.id)].orderIndex}`
                      : null
                  }
                />
              );
            })}
          </ol>

          {/* Feedback Section */}
          {/* <div className="border-t border-slate-200 bg-gradient-to-l from-amber-25 to-orange-25 p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 mb-1">
                  💭 מה דעתך על היחידה?
                </h3>
                <p className="text-sm text-slate-600">
                  המשוב שלך עוזר לנו לשפר את הקורס
                </p>
              </div>
              <FeedbackButton variant="unit" />
            </div>
          </div> */}

          {/* Assignments Section */}
          {((unit.assignments && unit.assignments.length > 0) || loadingAssignments) && (
            <div className="border-t border-slate-200 bg-slate-50/70 p-5 sm:p-6">
              <div className="mb-4">
                <h3 className="text-base font-semibold text-slate-900 mb-1">
                  מטלות היחידה
                </h3>
                <p className="text-sm text-slate-500">
                  מטלות שיש להגיש עבור יחידה זו
                </p>
              </div>

              {loadingAssignments ? (
                <div className="flex items-center justify-center py-8">
                  <div className="flex items-center gap-3 text-slate-600">
                    <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span className="text-sm font-medium">טוען מטלות...</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {unit.assignments && unit.assignments.map((assignment: any) => (
                    <AssignmentDisplay
                      key={assignment.id}
                      assignment={assignment}
                      userSubmission={userSubmissions.get(assignment.id)}
                      onSubmissionComplete={handleSubmissionComplete}
                      userId={userId || ''}
                      isDeadlinePassed={isDeadlinePassed}
                      meetingLabel={
                        planInfo?.meetingByAssignmentId?.[String(assignment.id)]
                          ? `מפגש ${planInfo.meetingByAssignmentId[String(assignment.id)].orderIndex}`
                          : null
                      }
                      deadlineIso={planInfo?.assignmentDeadlines?.[String(assignment.id)] ?? null}
                      penaltyPercent={planInfo?.assignmentPenalties?.[String(assignment.id)] ?? null}
                      courseDeadlineIso={planInfo?.courseDeadlineIso ?? null}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}