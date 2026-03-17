/**
 * Tests for TutorJobFeed (RSC)
 *
 * Covered cases:
 *  - Unauthenticated → redirect to /login
 *  - Authenticated as student → renders 403, not redirect
 *  - Authenticated as tutor, no jobs → renders empty state
 *  - Authenticated as tutor, jobs present → renders job cards
 *  - Rendered cards contain NO student_id / PII fields
 */

import { render, screen } from '@testing-library/react';
import React from 'react';

// ── mock next/navigation ───────────────────────────────────────────────────
// jest.mock is hoisted above const declarations, so the factory cannot
// close over a const. Use jest.fn() inside the factory and retrieve it
// via jest.mocked / require after the mock is set up.
jest.mock('next/navigation', () => ({ redirect: jest.fn() }));

// ── mock next/cache ────────────────────────────────────────────────────────
jest.mock('next/cache', () => ({
  unstable_cache: jest.fn(
    (fn: () => Promise<unknown>) =>
      async () =>
        fn(),
  ),
}));

// ── mock Supabase server client ────────────────────────────────────────────
// Factory cannot reference const declared in file body (hoisting).
// We mock it with jest.fn() and configure it per-test after import.
jest.mock('@/app/utils/supabase/server', () => ({
  createClient: jest.fn(),
}));

// ── mock Drizzle db ────────────────────────────────────────────────────────
jest.mock('@/app/db/client', () => ({
  db: { select: jest.fn() },
}));

import { redirect }  from 'next/navigation';
import TutorJobFeed  from '../TutorJobFeed';
import { db }        from '@/app/db/client';
import { createClient } from '@/app/utils/supabase/server';

const mockRedirect     = redirect     as jest.MockedFunction<typeof redirect>;
const mockDbSelect     = db.select    as jest.MockedFunction<typeof db.select>;
const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>;

// ── helpers ────────────────────────────────────────────────────────────────

function mockAuthAs(role: string | null) {
  const getUser = role === null
    ? jest.fn().mockResolvedValue({ data: { user: null } })
    : jest.fn().mockResolvedValue({
        data: { user: { id: 'user-1', user_metadata: {} } },
      });

  // Mock the profiles role lookup: supabase.from('profiles').select('role').eq(...).single()
  const profileSingle = jest.fn().mockResolvedValue({
    data: role !== null ? { role } : null,
  });
  const profileEq = jest.fn().mockReturnValue({ single: profileSingle });
  const profileSelect = jest.fn().mockReturnValue({ eq: profileEq });

  mockCreateClient.mockResolvedValue({
    auth: { getUser },
    from: jest.fn().mockReturnValue({ select: profileSelect }),
  } as never);
}

const SAMPLE_JOBS = [
  {
    id:          'job-1',
    subject:     'Math',
    location:    'Dhaka',
    hourly_rate: 500,
    description: 'Looking for a maths tutor for grade 10',
    created_at:  new Date('2025-01-01'),
  },
  {
    id:          'job-2',
    subject:     'Physics',
    location:    'Chittagong',
    hourly_rate: 600,
    description: 'Need physics tutor for HSC',
    created_at:  new Date('2025-01-02'),
  },
];

function mockJobs(jobs: typeof SAMPLE_JOBS) {
  // Chain: db.select({...}).from(table).where(...) → resolves to jobs
  const where = jest.fn().mockResolvedValue(jobs);
  const from  = jest.fn().mockReturnValue({ where });
  mockDbSelect.mockReturnValue({ from } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRedirect.mockImplementation(() => { throw new Error('REDIRECT'); });
});

// ── tests ──────────────────────────────────────────────────────────────────

describe('TutorJobFeed — auth guards', () => {
  it('redirects to /login when unauthenticated', async () => {
    mockAuthAs(null);
    mockJobs([]);

    await expect(async () => {
      const el = await TutorJobFeed();
      render(el);
    }).rejects.toThrow('REDIRECT');

    expect(mockRedirect).toHaveBeenCalledWith('/login');
  });

  it('renders 403 component (not redirect) when role is student', async () => {
    mockAuthAs('student');
    mockJobs([]);

    const el = await TutorJobFeed();
    render(el);

    expect(screen.getByText('403')).toBeInTheDocument();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('renders 403 when role is stranger', async () => {
    mockAuthAs('stranger');
    mockJobs([]);

    const el = await TutorJobFeed();
    render(el);

    expect(screen.getByText('403')).toBeInTheDocument();
  });
});

describe('TutorJobFeed — data display', () => {
  it('shows empty-state message when no jobs', async () => {
    mockAuthAs('tutor');
    mockJobs([]);

    const el = await TutorJobFeed();
    render(el);

    expect(screen.getByText(/no open jobs/i)).toBeInTheDocument();
  });

  it('renders a card for each job', async () => {
    mockAuthAs('tutor');
    mockJobs(SAMPLE_JOBS);

    const el = await TutorJobFeed();
    render(el);

    expect(screen.getByText('Math')).toBeInTheDocument();
    expect(screen.getByText('Physics')).toBeInTheDocument();
    expect(screen.getByText('Dhaka')).toBeInTheDocument();
    expect(screen.getByText('Chittagong')).toBeInTheDocument();
  });

  it('renders hourly_rate for each job', async () => {
    mockAuthAs('tutor');
    mockJobs(SAMPLE_JOBS);

    const el = await TutorJobFeed();
    render(el);

    expect(screen.getByText(/500/)).toBeInTheDocument();
    expect(screen.getByText(/600/)).toBeInTheDocument();
  });

  it('does NOT render any student_id in the DOM', async () => {
    mockAuthAs('tutor');
    const jobsWithStudentId = SAMPLE_JOBS.map((j) => ({
      ...j,
      student_id: 'SECRET-STUDENT-UUID',
    }));
    mockJobs(jobsWithStudentId as typeof SAMPLE_JOBS);

    const el = await TutorJobFeed();
    const { container } = render(el);

    expect(container.innerHTML).not.toContain('SECRET-STUDENT-UUID');
  });
});
