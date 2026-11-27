// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Field, inputClass } from './Field';
import { Icon } from './Icon';
import { TableScroll } from './TableScroll';
import { Button } from './Button';

afterEach(cleanup);

describe('Field', () => {
  it('ties the label to the control and announces hint + error', () => {
    render(
      <Field label="Term name" hint="e.g. Term 1 2027" error="Name is required">
        {(p) => <input {...p} className={inputClass} />}
      </Field>,
    );
    const input = screen.getByLabelText('Term name');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('e.g. Term 1 2027 Name is required');
  });

  it('has no aria-invalid or description without hint/error', () => {
    render(<Field label="Code">{(p) => <input {...p} />}</Field>);
    const input = screen.getByLabelText('Code');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });
});

describe('Icon', () => {
  it('is hidden from assistive tech unless labelled', () => {
    const { container } = render(<Icon name="check" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is a named image when labelled', () => {
    render(<Icon name="flag" label="Flagged" />);
    expect(screen.getByRole('img', { name: 'Flagged' })).toBeInTheDocument();
  });

  it('makes an icon-only button nameable', () => {
    render(<button aria-label="Delete document"><Icon name="x" /></button>);
    expect(screen.getByRole('button', { name: 'Delete document' })).toBeInTheDocument();
  });
});

describe('TableScroll', () => {
  it('is a named, keyboard-focusable scroll region', () => {
    render(<TableScroll label="Fee balances"><table><tbody><tr><td>x</td></tr></tbody></table></TableScroll>);
    const region = screen.getByRole('region', { name: 'Fee balances' });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});

describe('Button', () => {
  it('defaults to type="button" so it never submits a form by accident', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
  });

  it('loading: disabled, aria-busy, and shows the loading label', () => {
    render(<Button loading loadingText="Saving…">Save</Button>);
    const btn = screen.getByRole('button', { name: 'Saving…' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('not loading: no aria-busy, keeps its own disabled prop', () => {
    render(<Button disabled>Save</Button>);
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toBeDisabled();
    expect(btn).not.toHaveAttribute('aria-busy');
  });
});
