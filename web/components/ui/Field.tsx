'use client';

import { forwardRef, type InputHTMLAttributes } from 'react';

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  id: string;
}

const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, id, className = '', ...props },
  ref
) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`w-full rounded-2xl border bg-white px-4 py-3 font-medium text-slate-900 outline-none transition-all placeholder:text-slate-400 dark:bg-white/5 dark:text-white ${
          error
            ? 'border-red-500 focus:ring-2 focus:ring-red-500/30'
            : 'border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 dark:border-white/10'
        } ${className}`}
        {...props}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export default Field;
