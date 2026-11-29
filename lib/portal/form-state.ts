/** What a form action hands back to its form when something is wrong (on success it redirects instead). */
export type FormState = { error: string | null };
export const initialFormState: FormState = { error: null };
