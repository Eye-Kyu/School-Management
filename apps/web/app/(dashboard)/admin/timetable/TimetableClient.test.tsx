// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import TimetableClient from './TimetableClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => {
  apiFetch.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('TimetableClient add-slot form', () => {
  it('names each missing choice and a backwards time', async () => {
    render(
      <FeedbackProvider>
        <TimetableClient initialSlots={[]} classes={[]} subjects={[]} teachers={[]} />
      </FeedbackProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add slot' }));
    fireEvent.change(screen.getByLabelText(/Start time/), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: '09:20' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add slot' }).at(-1)!);

    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Class: Choose a class');
    expect(summary).toHaveTextContent('Teacher: Choose a teacher');
    expect(summary).toHaveTextContent('End time: The end time must be after the start time');
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
