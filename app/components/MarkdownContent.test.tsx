// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import MarkdownContent from './MarkdownContent';

afterEach(cleanup);

describe('MarkdownContent', () => {
  it('renders headings, lists and GFM tables', () => {
    const md = '## סוגי חשבונות\n\n- Root user\n- IAM user\n\n| סוג | הערה |\n|---|---|\n| Free Tier | 12 חודשים |';
    const { container } = render(<MarkdownContent content={md} />);
    expect(container.querySelector('h3')?.textContent).toBe('סוגי חשבונות');
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('table')).not.toBeNull();
    expect(container.querySelectorAll('td')[0].textContent).toBe('Free Tier');
  });

  it('does not render raw HTML (script / event handlers)', () => {
    const md = '<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">\n\ntext';
    const { container } = render(<MarkdownContent content={md} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('strips javascript: links', () => {
    const { container } = render(<MarkdownContent content={'[click](javascript:alert(1))'} />);
    const a = container.querySelector('a');
    expect(a?.getAttribute('href') ?? '').not.toMatch(/javascript:/i);
  });

  it('opens links in a new tab safely', () => {
    const { container } = render(<MarkdownContent content={'[AWS](https://aws.amazon.com)'} />);
    const a = container.querySelector('a')!;
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
  });

  it('keeps Hebrew lines that start with an English word right-to-left', () => {
    const md = 'AWS מציעה שתי דרכים\n\n- AWS תקים פרויקט\n\n| א | ב |\n|---|---|\n| AWS מגדירה | ג |';
    const { container } = render(<MarkdownContent content={md} />);
    expect((container.firstElementChild as HTMLElement).getAttribute('dir')).toBe('rtl');
    expect(container.querySelectorAll('[dir="auto"]')).toHaveLength(0);
  });

  it('renders code blocks left-to-right', () => {
    const { container } = render(<MarkdownContent content={'```bash\naws configure\n```'} />);
    expect(container.querySelector('pre')?.getAttribute('dir')).toBe('ltr');
  });
});
