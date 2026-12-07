"use client";

import { useEffect, useState } from "react";
import type { Lesson, LessonFile } from "../types";
import { supabase } from "@/lib/supabase";
import AudioHelpLink from "./AudioHelpLink";
import MarkdownContent from "@/app/components/MarkdownContent";
import { LessonType } from "@/lib/types/lesson-type";

type Props = {
  lesson: Lesson;
  isOpen: boolean;
  userId?: string;
  onVideoWatched?: () => void;
};

export default function LessonPanel({ lesson, isOpen, userId, onVideoWatched }: Props) {
  const [files, setFiles] = useState<LessonFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [hasRecordedView, setHasRecordedView] = useState(false);

  const isLab = lesson.is_lab;
  const isText = lesson.lessonType === LessonType.TEXT;
  const hasVideo = !isText && !!lesson.embedUrl;
  const hasTextContent = isText && !!lesson.content?.trim();
  const hasDescription = !!lesson.description;

  // Record view when panel opens with video or written content (שיעור קריאה נספר כנקרא בפתיחה)
  useEffect(() => {
    if (isOpen && (hasVideo || hasTextContent) && lesson.id && !hasRecordedView) {
      recordVideoView();
    }
  }, [isOpen, hasVideo, hasTextContent, lesson.id, hasRecordedView]);

  // Function to record video view
  const recordVideoView = async () => {
    try {
      // Use authenticatedFetch to include Authorization header
      const { authenticatedFetch } = await import('@/lib/utils/api-helpers');
      
      const response = await authenticatedFetch('/api/course/video-views', {
        method: 'POST',
        body: JSON.stringify({ lessonId: lesson.id }),
      });

      const data = await response.json();

      if (data.success) {
        setHasRecordedView(true);
        // Notify parent component that video was watched
        onVideoWatched?.();
      } else {
        console.error('Failed to record video view:', data.error);
      }
    } catch (error) {
      console.error('Error recording video view:', error);
    }
  };

  // Load lesson files
  useEffect(() => {
    if (isOpen && lesson.id) {
      const fetchFiles = async () => {
        setLoadingFiles(true);
        try {
          const { data: files } = await supabase
            .from("lesson_files")
            .select("*")
            .eq("lesson_id", lesson.id);
          
          setFiles(files || []);
        } catch (error) {
          console.error("Error fetching lesson files:", error);
          setFiles([]);
        } finally {
          setLoadingFiles(false);
        }
      };

      fetchFiles();
    }
  }, [isOpen, lesson.id]);

  if (!isOpen) return null;

  return (
    <div className={`mt-4 p-4 sm:p-5 rounded-xl border ${
      isLab
        ? "bg-orange-50/40 border-orange-200"
        : "bg-slate-50 border-slate-200"
    }`}>
      {/* LAB Header */}
      {isLab && (
        <div className="mb-5 pb-4 border-b border-orange-200/70">
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center justify-center w-10 h-10 bg-orange-100 rounded-xl">
              <svg className="w-5 h-5 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.78 0-2.678-2.153-1.415-3.414l5-5A2 2 0 009 9.586V5L8 4z" />
              </svg>
            </div>
            <div>
              <h3 className="text-base font-semibold text-orange-900">מעבדה מעשית</h3>
              <p className="text-sm text-orange-700">תרגול מעשי עם הוראות שלב אחר שלב</p>
            </div>
          </div>
        </div>
      )}

      {/* Content Layout - Stack video and description */}
      <div className="space-y-5">
        {/* Video Content */}
        {hasVideo && (
          <div>
            <div className="relative">
              <div className="w-full aspect-video rounded-lg overflow-hidden shadow-md bg-black ring-1 ring-black/5">
                <iframe
                  src={lesson.embedUrl}
                  className="w-full h-full"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                  title={lesson.title}
                />
              </div>
            </div>
            
            {/* Audio Help Link */}
            {/* <AudioHelpLink /> */}

            {/* Internet Requirements Note */}
            <div className="mt-3 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 rounded-lg bg-amber-50/70 ring-1 ring-amber-200/70 px-4 py-3">
              <div className="flex items-start gap-2.5">
                <svg className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" />
                </svg>
                <p className="text-xs text-amber-900 leading-relaxed">
                  <span className="font-semibold">דרישות אינטרנט לצפייה בשיעורים: </span>
                  חיבור יציב במהירות של 5 Mbps לפחות, ומומלץ 10 Mbps ומעלה לקבלת חוויית צפייה מיטבית. חיבור סלולרי או קליטה חלשה עלולים לגרום לעצירות ולטעינה איטית של הסרטונים.
                </p>
              </div>
              <a
                href="https://www.speedtest.net/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-amber-800 hover:text-amber-950 bg-white/80 hover:bg-white ring-1 ring-amber-200 px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex-shrink-0"
              >
                בדוק מהירות
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            </div>
          </div>
        )}

        {/* Written Lesson Content (Markdown) */}
        {hasTextContent && (
          <div className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6">
            <MarkdownContent content={lesson.content!} />
          </div>
        )}

        {/* Files Section */}
        {files.length > 0 && (
          <div className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6">
            <h4 className={`text-sm font-semibold mb-3 flex items-center gap-2 ${
              isLab ? "text-orange-900" : "text-slate-900"
            }`}>
              <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
              קבצים להורדה
            </h4>
            
            {loadingFiles ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                טוען קבצים...
              </div>
            ) : (
              <div className="space-y-2">
                {files.map((file) => (
                  <div key={file.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 transition-colors duration-200">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="inline-flex items-center justify-center w-8 h-8 bg-white ring-1 ring-slate-200 rounded-lg flex-shrink-0">
                        <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 truncate">{file.file_name}</p>
                        {file.file_size && (
                          <p className="text-xs text-slate-500">
                            {(file.file_size / 1024 / 1024).toFixed(1)} MB
                          </p>
                        )}
                      </div>
                    </div>
                    <a
                      href={file.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors flex-shrink-0"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      הורד
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Instructions/Description Section */}
        {hasDescription && (
          <div className="bg-white rounded-lg border border-slate-200 p-5 sm:p-6">
            <h4 className={`text-sm font-semibold mb-3 flex items-center gap-2 ${
              isLab ? "text-orange-900" : "text-slate-900"
            }`}>
              <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              {isLab ? "הוראות ביצוע" : "תיאור השיעור"}
            </h4>
            <div className={`text-sm leading-relaxed whitespace-pre-wrap ${
              isLab ? "text-slate-800" : "text-slate-700"
            }`} style={{ lineHeight: '1.7' }}>
              {lesson.description}
            </div>
            
            {/* LAB Footer - moved inside description section */}
            {isLab && (
              <div className="mt-6 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-2 text-sm text-blue-700">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span className="font-medium">עקוב אחר ההוראות בקפידה לקבלת התוצאה הטובה ביותר</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* No Content State */}
        {!hasVideo && !hasTextContent && !hasDescription && (
          <div className="flex items-center justify-center py-12 text-slate-500 bg-white rounded-lg border border-dashed border-slate-300">
            <div className="text-center">
              <svg className="w-10 h-10 mx-auto mb-3 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              <p className="text-sm font-medium text-slate-600">תוכן יתווסף בקרוב</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}