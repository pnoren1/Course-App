import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validateLessonInput } from './lessonService';
import { LessonType } from '@/lib/types/lesson-type';

const base = {
  unit_id: 'unit-1',
  title: 'בעיות נפוצות בפתיחת חשבון AWS',
  order: 3,
  description: '',
  duration: '',
  is_lab: false,
};

const whitespace = fc.array(fc.constantFrom(' ', '\n', '\t', '\r'), { maxLength: 20 }).map((a) => a.join(''));

describe('validateLessonInput', () => {
  it('accepts a valid text lesson and clears embedUrl', () => {
    const r = validateLessonInput({ ...base, lesson_type: 'text', content: '## כותרת\n- פריט', embedUrl: 'https://x' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.lesson_type).toBe(LessonType.TEXT);
      expect(r.value.embedUrl).toBeNull();
      expect(r.value.content).toBe('## כותרת\n- פריט');
    }
  });

  it('accepts a valid video lesson and clears content', () => {
    const r = validateLessonInput({ ...base, lesson_type: 'video', embedUrl: 'https://player.vimeo.com/video/1', content: 'x' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.content).toBeNull();
      expect(r.value.embedUrl).toBe('https://player.vimeo.com/video/1');
    }
  });

  it('defaults to video when lesson_type is missing', () => {
    const r = validateLessonInput({ ...base, embedUrl: 'https://a.b/c' });
    expect(r.ok && r.value.lesson_type).toBe(LessonType.VIDEO);
  });

  it('rejects unknown lesson types', () => {
    expect(validateLessonInput({ ...base, lesson_type: 'quiz', content: 'x' }).ok).toBe(false);
  });

  it('rejects non-https video links', () => {
    expect(validateLessonInput({ ...base, lesson_type: 'video', embedUrl: 'javascript:alert(1)' }).ok).toBe(false);
  });

  it('rejects missing input entirely', () => {
    expect(validateLessonInput(null).ok).toBe(false);
  });

  it('property: text lesson with empty/whitespace content is always rejected', () => {
    fc.assert(
      fc.property(whitespace, (content) => {
        expect(validateLessonInput({ ...base, lesson_type: 'text', content }).ok).toBe(false);
      })
    );
  });

  it('property: video lesson without embedUrl is always rejected', () => {
    fc.assert(
      fc.property(whitespace, fc.string(), (embedUrl, content) => {
        expect(validateLessonInput({ ...base, lesson_type: 'video', embedUrl, content }).ok).toBe(false);
      })
    );
  });

  it('property: order must be a positive integer', () => {
    fc.assert(
      fc.property(fc.oneof(fc.integer({ max: 0 }), fc.double({ noInteger: true })), (order) => {
        expect(validateLessonInput({ ...base, order, lesson_type: 'text', content: 'x' }).ok).toBe(false);
      })
    );
  });

  it('property: any non-blank content with valid fields is accepted as text', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0), fc.integer({ min: 1, max: 1000 }), (content, order) => {
        const r = validateLessonInput({ ...base, order, lesson_type: 'text', content });
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.content).toBe(content);
      })
    );
  });
});
