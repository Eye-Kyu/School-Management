// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import SafetyTipPage from './page';

const insert = vi.fn();
const from = vi.fn((_table: string) => ({ insert }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from: (t: string) => from(t) }) }));

const SCHOOL = '8f4cc8a1-f620-420c-8c9e-c5c08bf1a506';

beforeEach(() => {
  insert.mockReset();
  from.mockClear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

function fill(code: string, message: string) {
  fireEvent.change(screen.getByLabelText(/School ID/), { target: { value: code } });
  fireEvent.change(screen.getByLabelText(/What would you like to report/), { target: { value: message } });
  fireEvent.click(screen.getByRole('button', { name: 'Send anonymously' }));
}

describe('Anonymous safety report', () => {
  it('sends without reading the schools table (that read is blocked for signed-out users)', async () => {
    insert.mockResolvedValue({ error: null });
    render(<SafetyTipPage />);
    fill(SCHOOL.toUpperCase(), 'Someone is being bullied at break time');
    expect(await screen.findByText('Report sent')).toBeInTheDocument();
    expect(from).toHaveBeenCalledWith('safety_tips');
    expect(from).not.toHaveBeenCalledWith('schools');
    expect(insert).toHaveBeenCalledWith({ school_id: SCHOOL, message: 'Someone is being bullied at break time' });
  });

  it('says the school ID is wrong when the database rejects it', async () => {
    insert.mockResolvedValue({ error: { code: '23503', message: 'violates foreign key constraint' } });
    render(<SafetyTipPage />);
    fill('00000000-0000-4000-8000-000000000000', 'Something worrying happened');
    expect(await screen.findByText(/couldn’t find a school with that ID/, { selector: 'a' })).toBeInTheDocument();
  });

  it('checks the ID format and message length first', async () => {
    render(<SafetyTipPage />);
    fill('school-123', 'help');
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('doesn’t look like a school ID');
    expect(summary).toHaveTextContent('at least 10 characters');
    expect(insert).not.toHaveBeenCalled();
  });
});
