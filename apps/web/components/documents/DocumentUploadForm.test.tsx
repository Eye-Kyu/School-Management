// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import DocumentUploadForm from './DocumentUploadForm';

const apiUpload = vi.fn();
const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({
  apiUpload: (...a: unknown[]) => apiUpload(...a),
  apiFetch: (...a: unknown[]) => apiFetch(...a),
  ApiError: class ApiError extends Error {},
}));
vi.mock('./ScopePicker', () => ({ default: () => null }));

function file(name: string, bytes: number) {
  const f = new File(['x'], name, { type: 'application/pdf' });
  Object.defineProperty(f, 'size', { value: bytes });
  return f;
}

beforeEach(() => {
  apiUpload.mockReset();
  apiFetch.mockReset().mockResolvedValue({});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('DocumentUploadForm', () => {
  it('says what is missing (Upload used to do nothing)', async () => {
    render(<DocumentUploadForm onUploaded={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('File: Choose the file to upload');
    expect(summary).toHaveTextContent('Title: Give the document a title');
    expect(apiUpload).not.toHaveBeenCalled();
  });

  it('rejects a file over 25 MB before uploading it', async () => {
    render(<DocumentUploadForm onUploaded={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [file('big.pdf', 30 * 1024 * 1024)] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByText('File: That file is 30.0 MB. The limit is 25 MB.')).toBeInTheDocument();
    expect(apiUpload).not.toHaveBeenCalled();
  });

  it('suggests a title from the file name and uploads into a fixed scope', async () => {
    const onUploaded = vi.fn();
    apiUpload.mockResolvedValue({ id: 'd1', title: 'Term 3 past paper' });
    render(
      <DocumentUploadForm fixedScope={{ scopeType: 'ASSIGNMENT', scopeSubtype: 'HOMEWORK', scopeId: 'h1' }} showTags={false} submitLabel="Attach" onUploaded={onUploaded} onCancel={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [file('Term_3-past paper.pdf', 1000)] } });
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Term 3 past paper');
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    const body = apiUpload.mock.calls[0]![1] as FormData;
    expect(body.get('scopeType')).toBe('ASSIGNMENT');
    expect(body.get('scopeId')).toBe('h1');
    expect(body.get('tags')).toBeNull();
  });
});
