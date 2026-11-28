// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { z } from 'zod';
import { ErrorSummary } from './ErrorSummary';
import { fieldErrors } from '@/lib/forms/fieldErrors';

afterEach(cleanup);

describe('fieldErrors', () => {
  const schema = z
    .object({ name: z.string().min(1), start: z.string().min(1), end: z.string().min(1) })
    .refine((d) => d.start < d.end, { message: 'start must be before end', path: ['end'] });

  it('keeps the first issue per field and applies custom wording', () => {
    const r = schema.safeParse({ name: '', start: '', end: '' });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(fieldErrors(r.error, { name: 'Enter a name' })).toEqual({
      name: 'Enter a name',
      start: expect.any(String),
      end: expect.any(String),
    });
  });

  it('lets a function word a cross-field refine differently', () => {
    const r = schema.safeParse({ name: 'x', start: '2027-02-01', end: '2027-01-01' });
    if (r.success) throw new Error('expected failure');
    const out = fieldErrors(r.error, { end: (i) => (i.code === 'custom' ? 'End must be after start' : 'Enter an end') });
    expect(out).toEqual({ end: 'End must be after start' });
  });
});

describe('ErrorSummary', () => {
  it('renders nothing without errors', () => {
    const { container } = render(<ErrorSummary errors={{}} labels={{ name: 'Name' }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('takes focus, lists errors in field order, and links each to its field', () => {
    const scroll = vi.fn();
    render(
      <>
        <ErrorSummary errors={{ end: 'Enter an end', name: 'Enter a name' }} labels={{ name: 'Name', end: 'End date' }} ids={{ end: 'f-end' }} />
        <input id="name" />
        <input id="f-end" />
      </>,
    );
    const box = screen.getByRole('alert');
    expect(box).toHaveFocus();
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Name: Enter a name', 'End date: Enter an end']);
    expect(links[1]).toHaveAttribute('href', '#f-end');

    const end = document.getElementById('f-end')!;
    end.scrollIntoView = scroll;
    fireEvent.click(links[1]!);
    expect(end).toHaveFocus();
  });

  it('shows a form-level (server) message', () => {
    render(<ErrorSummary errors={{}} labels={{ name: 'Name' }} message="Network error" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('alert')).toHaveTextContent('Network error');
  });
});
