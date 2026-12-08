'use client';

import { useFormStatus } from 'react-dom';
import type { ReactNode } from 'react';
import { useFormPending } from './ActionForm';

/**
 * A submit button that disables itself and shows "Please wait…" while its form
 * is sending. Works in plain <form action> forms (useFormStatus) and inside
 * ActionForm (its own pending flag).
 */
export default function SubmitButton({
  children, className, confirm,
}: { children: ReactNode; className: string; confirm?: string }) {
  const { pending: formStatusPending } = useFormStatus();
  const actionFormPending = useFormPending();
  const pending = formStatusPending || actionFormPending;
  return (
    <button
      type="submit"
      disabled={pending}
      data-pending={pending ? 'true' : undefined} // AutoRefresh waits while this is set
      className={className}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {pending ? 'Please wait…' : children}
    </button>
  );
}
