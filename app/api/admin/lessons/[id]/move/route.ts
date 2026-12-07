import { NextRequest, NextResponse } from 'next/server';
import { requireSystemAdminAuth } from '@/lib/utils/admin-auth';
import { moveLesson } from '@/lib/services/lessonService';

/** POST { direction: 'up' | 'down' } - moves a lesson one step inside its unit */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase } = await requireSystemAdminAuth(request);
    const { id } = await params;

    const body = await request.json().catch(() => null);
    const direction = body?.direction;
    if (direction !== 'up' && direction !== 'down') {
      return NextResponse.json({ error: 'כיוון הזזה לא תקין' }, { status: 400 });
    }

    const result = await moveLesson(supabase, id, direction);
    if (result === 'not_found') {
      return NextResponse.json({ error: 'השיעור לא נמצא' }, { status: 404 });
    }
    return NextResponse.json({ success: true, moved: result === 'moved' });
  } catch (e) {
    if (e instanceof NextResponse) return e;
    console.error('Error moving lesson:', e);
    return NextResponse.json({ error: 'שגיאה בשינוי סדר השיעור' }, { status: 500 });
  }
}
