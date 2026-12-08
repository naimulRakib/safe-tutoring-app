/**
 * What a form action hands back to its form. On a problem: `error`. On success
 * a form either redirects to another page, or — when it stays on the same page
 * (chat, review) — returns `saved`, a counter that goes up on every success so
 * the form knows to refresh the page's data and clear itself.
 */
export type FormState = { error: string | null; saved?: number; info?: string }; // info: a message to show after success (e.g. the class code)
export const initialFormState: FormState = { error: null };
