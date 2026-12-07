import { NextRequest, NextResponse } from 'next/server';
import { requireSystemAdminAuth } from '@/lib/utils/admin-auth';
import { deleteLesson, updateLesson, validateLessonInput } from '@/lib/services/lessonService';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase } = await requireSystemAdminAuth(request);
    const { id } = await params;

    const body = await request.json().catch(() => null);
    const result = validateLessonInput(body);
    if (!result.ok) {
      return NextResponse.json({ error: result.errors.join(', '), errors: result.errors }, { status: 400 });
    }

    const lesson = await updateLesson(supabase, id, result.value);
    if (!lesson) {
      return NextResponse.json({ error: 'השיעור לא נמצא' }, { status: 404 });
    }
    return NextResponse.json({ lesson });
  } catch (e) {
    if (e instanceof NextResponse) return e;
    console.error('Error updating lesson:', e);
    return NextResponse.json({ error: 'שגיאה בעדכון השיעור' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase } = await requireSystemAdminAuth(request);
    const { id } = await params;

    const deleted = await deleteLesson(supabase, id);
    if (!deleted) {
      return NextResponse.json({ error: 'השיעור לא נמצא' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (e) {
    if (e instanceof NextResponse) return e;
    console.error('Error deleting lesson:', e);
    return NextResponse.json({ error: 'שגיאה במחיקת השיעור' }, { status: 500 });
  }
}
