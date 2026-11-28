// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ProfileClient from './ProfileClient';
import { FeedbackProvider } from '@/components/ui/Feedback';

const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/UserAvatar', () => ({ default: () => null }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { updateUser: async () => ({ error: null }) } }) }));

function setup() {
  render(
    <FeedbackProvider>
      <ProfileClient fullName="Jane Otieno" email="jane@example.com" phone="" role="PARENT" avatarUrl={null} notifPrefs={[]} />
    </FeedbackProvider>,
  );
}

beforeEach(() => {
  apiFetch.mockReset().mockResolvedValue({});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('ProfileClient', () => {
  it('saves a local phone number in +254 form', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: '0712 345 678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/users/me', expect.anything()));
    expect(JSON.parse(apiFetch.mock.calls[0]![1].body)).toEqual({ fullName: 'Jane Otieno', phone: '+254712345678' });
  });

  it('does not save an unsaved name edit when picking a picture', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: 'Typo Nme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Choose a picture' }));
    fireEvent.click(screen.getByRole('button', { name: 'Picture 1 of 8' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(JSON.parse(apiFetch.mock.calls[0]![1].body).fullName).toBe('Jane Otieno');
  });

  it('names each notification switch and reports a failed save (was ignored)', async () => {
    setup();
    expect(screen.getByRole('switch', { name: 'Student absence by SMS' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('switch', { name: 'Student absence by SMS' }));
    apiFetch.mockRejectedValue(new Error('Server unavailable'));
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    expect(await screen.findByText('Server unavailable')).toBeInTheDocument();
  });

  it('checks the new password before sending it', async () => {
    setup();
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: 'other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('New password: Use at least 8 characters');
    expect(summary).toHaveTextContent('Confirm new password: The two passwords don’t match');
  });
});
