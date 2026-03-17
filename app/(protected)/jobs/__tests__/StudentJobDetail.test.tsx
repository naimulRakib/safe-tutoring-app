/**
 * Tests for StudentJobDetail (RSC)
 *
 * Covered cases:
 *  - Unauthenticated → redirect to /login
 *  - Authenticated as tutor → renders 403 (not redirect)
 *  - Job not found (query returns []) → renders 404
 *  - Job belongs to another student (same []) → identical 404 (enumeration prevention)
 *  - Job found, no applications → renders job + empty applications
 *  - Job found, applications present → renders application cards
 *  - Application cards NEVER contain tutor email/phone/raw id (PII guard)
 */

import { render, screen } from '@testing-library/react';
import React from 'react';

// ── mock next/navigation ───────────────────────────────────────────────────
jest.mock('next/navigation', () => ({ redirect: jest.fn(), useRouter: jest.fn(() => ({ refresh: jest.fn() })) }));

// ── mock next/cache ───────────────────────────────────────────────────────
jest.mock('next/cache', () => ({
  revalidateTag: jest.fn(),
}));

// ── mock Supabase server client ────────────────────────────────────────────
jest.mock('@/app/utils/supabase/server', () => ({
  createClient: jest.fn(),
}));

// ── mock Drizzle db ────────────────────────────────────────────────────────
jest.mock('@/app/db/client', () => ({
  db: { select: jest.fn() },
}));

import { redirect }    from 'next/navigation';
import StudentJobDetail from '../[jobId]/StudentJobDetail';
import { db }          from '@/app/db/client';
import { createClient } from '@/app/utils/supabase/server';

const mockRedirect     = redirect     as jest.MockedFunction<typeof redirect>;
const mockDbSelect     = db.select    as jest.MockedFunction<typeof db.select>;
const mockCreateClient = createClient as jest.MockedFunction<typeof createClient>;

// ── helpers ────────────────────────────────────────────────────────────────

const STUDENT_ID = 'student-uuid-1111';
const JOB_ID     = '22222222-2222-2222-2222-222222222222';

let selectCallCount = 0;
let mockJobResult:  object[] = [];
let mockAppsResult: object[] = [];

function buildSelectChain() {
  selectCallCount = 0;

  const makeWhere = (resultFn: () => object[]) =>
    jest.fn().mockImplementation(async () => resultFn());

  const whereJob  = makeWhere(() => mockJobResult);
  const whereApps = makeWhere(() => mockAppsResult);

  const leftJoin2 = jest.fn(() => ({ where: whereApps }));
  const leftJoin1 = jest.fn(() => ({ leftJoin: leftJoin2, where: whereApps }));

  let fromCallCount = 0;
  const from = jest.fn(() => {
    fromCallCount++;
    if (fromCallCount === 1) {
      return { where: whereJob };
    }
    return { where: whereApps, leftJoin: leftJoin1 };
  });

  mockDbSelect.mockReturnValue({ from } as never);
}

function mockAuthAs(role: string | null, id = STUDENT_ID) {
  const getUser = role === null
    ? jest.fn().mockResolvedValue({ data: { user: null } })
    : jest.fn().mockResolvedValue({
        data: { user: { id, user_metadata: {} } },
      });

  // Mock profiles role lookup: supabase.from('profiles').select('role, not_hiring_count').eq(...).single()
  const single = jest.fn().mockResolvedValue({ data: role !== null ? { role, not_hiring_count: 0 } : null });
  const eq     = jest.fn().mockReturnValue({ single });
  const select = jest.fn().mockReturnValue({ eq });

  mockCreateClient.mockResolvedValue({
    auth: { getUser },
    from:  jest.fn().mockReturnValue({ select }),
  } as never);
}

const SAMPLE_JOB = {
  id:                JOB_ID,
  student_id:        STUDENT_ID,
  subject:           'Chemistry',
  location:          'Sylhet',
  hourly_rate:       700,
  description:       'Need HSC chemistry tutor',
  status:            'open',
  application_count: 1,
  created_at:        new Date('2025-03-01'),
};

const SAMPLE_APPS = [
  {
    id:                     'app-1',
    message:                'I have 3 years of chemistry teaching experience.',
    created_at:             new Date('2025-03-02'),
    display_name:           'Rahim Uddin',
    subject_specialization: 'Physical Chemistry',
    status:                 'pending',
    tutor_id:               'tutor-uuid-3333',
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  selectCallCount = 0;
  mockJobResult   = [];
  mockAppsResult  = [];
  buildSelectChain();
  mockRedirect.mockImplementation(() => { throw new Error('REDIRECT'); });
});

// ── tests ──────────────────────────────────────────────────────────────────

describe('StudentJobDetail — auth guards', () => {
  it('redirects to /login when unauthenticated', async () => {
    mockAuthAs(null);

    await expect(async () => {
      const el = await StudentJobDetail({ jobId: JOB_ID });
      render(el);
    }).rejects.toThrow('REDIRECT');

    expect(mockRedirect).toHaveBeenCalledWith('/login');
  });

  it('renders 403 (not redirect) when role is tutor', async () => {
    mockAuthAs('tutor');

    const el = await StudentJobDetail({ jobId: JOB_ID });
    render(el);

    expect(screen.getByText('403')).toBeInTheDocument();
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});

describe('StudentJobDetail — 404 / enumeration prevention', () => {
  beforeEach(() => {
    mockAuthAs('student');
    mockJobResult  = [];
    mockAppsResult = [];
    buildSelectChain();
  });

  it('renders 404 when job row is empty', async () => {
    const el = await StudentJobDetail({ jobId: JOB_ID });
    render(el);
    expect(screen.getByText('404')).toBeInTheDocument();
  });

  it('404 and "wrong owner" responses are visually identical', async () => {
    // First call: not found
    const el1 = await StudentJobDetail({ jobId: JOB_ID });
    const { container: c1 } = render(el1);

    // Second call: also empty (simulating wrong owner filtered by WHERE)
    selectCallCount = 0;
    const el2 = await StudentJobDetail({ jobId: JOB_ID });
    const { container: c2 } = render(el2);

    expect(c1.innerHTML).toBe(c2.innerHTML);
  });
});

describe('StudentJobDetail — data display', () => {
  beforeEach(() => {
    mockAuthAs('student');
    mockJobResult  = [SAMPLE_JOB];
    mockAppsResult = SAMPLE_APPS;
    buildSelectChain();
  });

  it('renders job subject and location', async () => {
    const el = await StudentJobDetail({ jobId: JOB_ID });
    render(el);

    expect(screen.getAllByText('Chemistry').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Sylhet')).toBeInTheDocument();
  });

  it('renders hourly rate', async () => {
    const el = await StudentJobDetail({ jobId: JOB_ID });
    render(el);
    expect(screen.getByText(/700/)).toBeInTheDocument();
  });

  it('renders application display_name and message', async () => {
    const el = await StudentJobDetail({ jobId: JOB_ID });
    render(el);

    expect(screen.getByText('Rahim Uddin')).toBeInTheDocument();
    expect(
      screen.getByText(/3 years of chemistry teaching experience/i),
    ).toBeInTheDocument();
  });

  it('shows empty applications message when no applications', async () => {
    mockAppsResult = [];
    buildSelectChain();
    const el = await StudentJobDetail({ jobId: JOB_ID });
    render(el);
    expect(screen.getByText(/no applications yet/i)).toBeInTheDocument();
  });
});

describe('StudentJobDetail — PII guard', () => {
  it('does NOT render tutor email, phone, or raw user id in the DOM', async () => {
    mockAuthAs('student');
    mockJobResult  = [SAMPLE_JOB];
    mockAppsResult = [
      {
        ...SAMPLE_APPS[0],
        tutor_email:  'tutor@secret.com',
        tutor_phone:  '+8801700000000',
        raw_tutor_id: 'raw-uuid-pii',
      },
    ];
    buildSelectChain();

    const el = await StudentJobDetail({ jobId: JOB_ID });
    const { container } = render(el);

    expect(container.innerHTML).not.toContain('tutor@secret.com');
    expect(container.innerHTML).not.toContain('+8801700000000');
    expect(container.innerHTML).not.toContain('raw-uuid-pii');
  });
});
