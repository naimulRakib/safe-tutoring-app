'use client';

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from 'react';
import { initialFormState, type FormState } from '@/lib/portal/form-state';

const PendingContext = createContext(false);
/** True while the surrounding ActionForm is sending (used by SubmitButton). */
export const useFormPending = () => useContext(PendingContext);

/**
 * A form wired to a server action that reports problems IN PLACE.
 *
 * Why not a plain <form action={...}>? React clears every field after such a
 * form is submitted, so a rejected "new request" would wipe everything the
 * user typed. Here we call the action ourselves, which leaves the fields as
 * they were, and show the error above the form. On success the action
 * redirects (or, with resetOnSuccess, the form is cleared — used for chat).
 */
export default function ActionForm({
  action, children, className, resetOnSuccess = false,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, initialFormState);
  const ref = useRef<HTMLFormElement>(null);
  const wasPending = useRef(false);

  useEffect(() => {
    if (wasPending.current && !pending && !state.error && resetOnSuccess) ref.current?.reset();
    wasPending.current = pending;
  }, [pending, state.error, resetOnSuccess]);

  // Bring the message into view: the form can be long and the error sits at the top.
  useEffect(() => {
    if (state.error) ref.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [state]);

  return (
    <PendingContext.Provider value={pending}>
      <form
        ref={ref}
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        {state.error && (
          <div role="alert" className="mb-6 bg-red-500/10 border border-red-500/30 text-red-300 text-sm rounded-xl px-4 py-3">
            {state.error}
          </div>
        )}
        {children}
      </form>
    </PendingContext.Provider>
  );
}
