import '@testing-library/jest-dom';

// Set env vars required by module-load guards in server components and actions.
// These must be set here (before any module is imported) because jest.mock
// hoisting means process.env assignments in test file bodies run too late.
process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://test.supabase.co';
process.env.DATABASE_URL             = process.env.DATABASE_URL             || 'postgres://user:pass@host:6543/db';
