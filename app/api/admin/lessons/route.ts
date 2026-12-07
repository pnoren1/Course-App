import { NextRequest, NextResponse } from 'next/server';
import { requireSystemAdminAuth } from '@/lib/utils/admin-auth';
import { createLesson, listLessons, validateLessonInput } from '@/lib/services/lessonService';

// תוכן הקורס משותף לכל הארגונים - ניהול שיעורים מיועד למנהלי מערכת בלבד (כמו יחידות)

export async function GET(request: NextRequest) {
  try {
    const { supabase } = await requireSystemAdminAuth(request);
    const lessons = await listLessons(supabase);
    return NextResponse.json({ lessons });
  } catch (e) {
    if (e instanceof NextResponse) return e;
    console.error('Error listing lessons:', e);
    return NextResponse.json({ error: 'שגיאה בטעינת השיעורים' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase } = await requireSystemAdminAuth(request);

    const body = await request.json().catch(() => null);
    const result = validateLessonInput(body);
    if (!result.ok) {
      return NextResponse.json({ error: result.errors.join(', '), errors: result.errors }, { status: 400 });
    }

    const lesson = await createLesson(supabase, result.value);
    return NextResponse.json({ lesson }, { status: 201 });
  } catch (e) {
    if (e instanceof NextResponse) return e;
    console.error('Error creating lesson:', e);
    return NextResponse.json({ error: 'שגיאה ביצירת השיעור' }, { status: 500 });
  }
}
