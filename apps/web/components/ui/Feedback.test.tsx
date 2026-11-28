// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { FeedbackProvider, useConfirm, usePrompt, useToast } from './Feedback';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function Harness({ onResult }: { onResult: (ok: boolean) => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  return (
    <>
      <button
        onClick={async () =>
          onResult(await confirm({ title: 'Delete this event?', body: 'It cannot be undone.', confirmLabel: 'Delete', tone: 'danger' }))
        }
      >
        open
      </button>
      <button onClick={() => toast.error('Delete failed')}>fail</button>
    </>
  );
}

describe('useConfirm', () => {
  it('resolves true on the confirm button and closes', async () => {
    const onResult = vi.fn();
    render(<FeedbackProvider><Harness onResult={onResult} /></FeedbackProvider>);
    fireEvent.click(screen.getByText('open'));

    const dialog = screen.getByRole('alertdialog', { name: 'Delete this event?' });
    expect(dialog).toHaveAccessibleDescription('It cannot be undone.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Delete' })); });

    expect(onResult).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('resolves false on Escape, and danger dialogs start focused on Cancel', async () => {
    const onResult = vi.fn();
    render(<FeedbackProvider><Harness onResult={onResult} /></FeedbackProvider>);
    fireEvent.click(screen.getByText('open'));

    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });

    expect(onResult).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('falls back to window.confirm outside the provider', async () => {
    const spy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    await act(async () => { fireEvent.click(screen.getByText('open')); });

    expect(spy).toHaveBeenCalledWith('Delete this event?\n\nIt cannot be undone.');
    expect(onResult).toHaveBeenCalledWith(true);
  });
});

describe('useToast', () => {
  it('shows an error toast as an alert and removes it after a while', () => {
    vi.useFakeTimers();
    render(<FeedbackProvider><Harness onResult={() => {}} /></FeedbackProvider>);
    fireEvent.click(screen.getByText('fail'));

    expect(screen.getByRole('alert')).toHaveTextContent('Delete failed');
    act(() => { vi.advanceTimersByTime(8000); });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

function PromptHarness({ onResult, required }: { onResult: (v: string | null) => void; required?: boolean }) {
  const prompt = usePrompt();
  return (
    <button onClick={async () => onResult(await prompt({ title: 'Revoke prefect?', label: 'Reason', confirmLabel: 'Revoke', tone: 'danger', required }))}>
      ask
    </button>
  );
}

describe('usePrompt', () => {
  it('starts in the labelled text box and resolves the trimmed text', async () => {
    const onResult = vi.fn();
    render(<FeedbackProvider><PromptHarness onResult={onResult} /></FeedbackProvider>);
    fireEvent.click(screen.getByText('ask'));

    const box = screen.getByLabelText('Reason');
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: '  Left the school  ' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Revoke' })); });
    expect(onResult).toHaveBeenCalledWith('Left the school');
  });

  it('resolves null on Cancel, so the caller can stop', async () => {
    const onResult = vi.fn();
    render(<FeedbackProvider><PromptHarness onResult={onResult} /></FeedbackProvider>);
    fireEvent.click(screen.getByText('ask'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(onResult).toHaveBeenCalledWith(null);
  });

  it('explains a required, empty reason instead of resolving', async () => {
    const onResult = vi.fn();
    render(<FeedbackProvider><PromptHarness onResult={onResult} required /></FeedbackProvider>);
    fireEvent.click(screen.getByText('ask'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Revoke' })); });
    expect(onResult).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Reason/)).toHaveAccessibleDescription('Enter reason');
  });
});
