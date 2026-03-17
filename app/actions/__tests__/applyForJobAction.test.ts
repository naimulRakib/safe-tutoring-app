/**
 * Tests for applyForJobAction
 *
 * Strategy: mock Supabase auth, Drizzle db, and next/cache so we can
 * exercise all 7 transaction steps and every guard without a real DB.
 *
 * Covered cases:
 *  - Unauthenticated caller → throws "Unauthenticated"
 *  - Non-tutor caller       → throws "Forbidden"
 *  - Invalid jobId UUID     → throws validation error
 *  - Message too short      → throws validation error
 *  - Job not found / closed → throws "no longer accepting"
 *  - Duplicate application  → throws "already applied"
 *  - Cap reached (count≥5)  → throws "Maximum applications reached"
 *  - Happy path             → inserts, increments, calls revalidateTag
 *  - tutorId never from params (verified by checking mock call args)
 */

// ── set env before any module is loaded ───────────────────────────────────
// Must come before jest.mock calls because jest.mock is hoisted but
// process.env assignments in the file body are NOT — they run after hoisting.
// Setting them here (in the file body, before imports) still runs after
// hoisting, so we set them in the jest.mock factory for the module that
// reads them at load time (applyForJobAction.ts).
// The cleanest solution: mock the env-dependent imports so the guard never runs.

// ── mock next/cache ────────────────────────────────────────────────────────
jest.mock('next/cache', () => ({
  revalidateTag: jest.fn(),
}));

// ── mock Supabase server client ────────────────────────────────────────────
jest.mock('@/app/utils/supabase/server', () => ({
  createClient: jest.fn(),
}));

// ── mock Drizzle db (no env guard in client.ts matters since we mock it) ──
jest.mock('@/app/db/client', () => ({
  db: { transaction: jest.fn() },
}));

import { applyForJobAction }    from '../applyForJobAction';
import { revalidateTag }        from 'next/cache';
import { createClient }         from '@/app/utils/supabase/server';
import { db }                   from '@/app/db/client';

const mockCreateClient  = createClient  as jest.MockedFunction<typeof createClient>;
const mockRevalidateTag = revalidateTag as jest.MockedFunction<typeof revalidateTag>;
const mockTransaction   = db.transaction as jest.MockedFunction<typeof db.transaction>;

// ── tx mock builders ──────────────────────────────────────────────────────

const VALID_JOB_ID = '550e8400-e29b-41d4-a716-446655440000';
const TUTOR_ID     = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
const STUDENT_ID   = 'b1ffcc88-8d1a-5ff9-ccdd-7ccacca91b22';
const VALID_MSG    = 'I am very interested in this job and have 5 years experience.';

type MockTx = {
  select:  jest.Mock;
  insert:  jest.Mock;
  update:  jest.Mock;
  _forResult: object | null;
  _dupResult:  object | null;
};

function buildMockTx(
  jobRow:    object | null,
  dupFound:  boolean,
): MockTx {
  const mockForChain   = jest.fn().mockResolvedValue(jobRow ? [jobRow] : []);
  const mockWhereS1    = jest.fn(() => ({ for: mockForChain }));
  const mockFromS1     = jest.fn(() => ({ where: mockWhereS1 }));

  const mockWhereS2    = jest.fn().mockResolvedValue(dupFound ? [{ id: 'x' }] : []);
  const mockFromS2     = jest.fn(() => ({ where: mockWhereS2 }));

  const mockValuesChain = jest.fn().mockResolvedValue(undefined);
  const mockInsertChain = jest.fn(() => ({ values: mockValuesChain }));

  const mockWhereU     = jest.fn().mockResolvedValue(undefined);
  const mockSetChain   = jest.fn(() => ({ where: mockWhereU }));
  const mockUpdateFn   = jest.fn(() => ({ set: mockSetChain }));

  let selectCount = 0;
  const mockSelect = jest.fn(() => {
    selectCount++;
    return selectCount === 1 ? { from: mockFromS1 } : { from: mockFromS2 };
  });

  return {
    select:     mockSelect,
    insert:     mockInsertChain,
    update:     mockUpdateFn,
    _forResult: jobRow,
    _dupResult: dupFound ? { id: 'x' } : null,
  };
}

function mockAuthAs(role: string | null, id = TUTOR_ID) {
  const getUser = role === null
    ? jest.fn().mockResolvedValue({ data: { user: null } })
    : jest.fn().mockResolvedValue({
        data: { user: { id, user_metadata: {} } },
      });

  // Mock profiles role lookup: supabase.from('profiles').select('role').eq(...).single()
  const single = jest.fn().mockResolvedValue({ data: role !== null ? { role } : null });
  const eq     = jest.fn().mockReturnValue({ single });
  const selectProfiles = jest.fn().mockReturnValue({ eq });

  // Mock bridge insert: supabase.from('applications').insert(...).select('id').single()
  const bridgeSingle  = jest.fn().mockResolvedValue({ data: { id: 'bridge-app-id' } });
  const bridgeSelect  = jest.fn().mockReturnValue({ single: bridgeSingle });
  const bridgeInsert  = jest.fn().mockReturnValue({ select: bridgeSelect });

  const mockFrom = jest.fn((table: string) => {
    if (table === 'profiles') return { select: selectProfiles };
    if (table === 'applications') return { insert: bridgeInsert };
    return { select: selectProfiles };
  });

  mockCreateClient.mockResolvedValue({
    auth: { getUser },
    from: mockFrom,
  } as never);
}

function setupTransaction(tx: MockTx) {
  mockTransaction.mockImplementation(async (cb) => cb(tx as never));
}

beforeEach(() => {
  jest.clearAllMocks();
});

// ── tests ──────────────────────────────────────────────────────────────────

describe('applyForJobAction — auth guards', () => {
  it('throws Unauthenticated when no user in session', async () => {
    mockAuthAs(null);
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow('Unauthenticated');
  });

  it('throws Forbidden when user role is student', async () => {
    mockAuthAs('student');
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow('Forbidden');
  });

  it('throws Forbidden when user role is stranger', async () => {
    mockAuthAs('stranger');
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow('Forbidden');
  });
});

describe('applyForJobAction — input validation', () => {
  it('throws on invalid UUID jobId', async () => {
    mockAuthAs('tutor');
    await expect(applyForJobAction('not-a-uuid', VALID_MSG)).rejects.toThrow(/uuid/i);
  });

  it('throws when message is too short', async () => {
    mockAuthAs('tutor');
    await expect(applyForJobAction(VALID_JOB_ID, 'too short')).rejects.toThrow(/10 characters/i);
  });

  it('throws when message is empty', async () => {
    mockAuthAs('tutor');
    await expect(applyForJobAction(VALID_JOB_ID, '')).rejects.toThrow();
  });
});

describe('applyForJobAction — transaction step guards', () => {
  beforeEach(() => {
    mockAuthAs('tutor');
  });

  it('STEP 2: throws when job row is not found', async () => {
    setupTransaction(buildMockTx(null, false));
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow(
      'This job is no longer accepting applications.',
    );
  });

  it('STEP 2: throws when job status is reviewing', async () => {
    setupTransaction(buildMockTx(
      { id: VALID_JOB_ID, status: 'reviewing', application_count: 3, student_id: STUDENT_ID }, false,
    ));
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow(
      'This job is no longer accepting applications.',
    );
  });

  it('STEP 2: throws when job status is closed', async () => {
    setupTransaction(buildMockTx(
      { id: VALID_JOB_ID, status: 'closed', application_count: 5, student_id: STUDENT_ID }, false,
    ));
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow(
      'This job is no longer accepting applications.',
    );
  });

  it('STEP 3: throws when tutor already applied', async () => {
    setupTransaction(buildMockTx(
      { id: VALID_JOB_ID, status: 'open', application_count: 2, student_id: STUDENT_ID }, true,
    ));
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow(
      'You have already applied for this job.',
    );
  });

  it('STEP 4: throws when application_count is exactly 5', async () => {
    setupTransaction(buildMockTx(
      { id: VALID_JOB_ID, status: 'open', application_count: 5, student_id: STUDENT_ID }, false,
    ));
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow(
      'Maximum applications reached.',
    );
  });

  it('STEP 4: throws when application_count exceeds 5', async () => {
    setupTransaction(buildMockTx(
      { id: VALID_JOB_ID, status: 'open', application_count: 7, student_id: STUDENT_ID }, false,
    ));
    await expect(applyForJobAction(VALID_JOB_ID, VALID_MSG)).rejects.toThrow(
      'Maximum applications reached.',
    );
  });
});

describe('applyForJobAction — happy path', () => {
  let tx: MockTx;

  beforeEach(() => {
    mockAuthAs('tutor');
    tx = buildMockTx({ id: VALID_JOB_ID, status: 'open', application_count: 2, student_id: STUDENT_ID }, false);
    setupTransaction(tx);
  });

  it('inserts application with server-sourced tutorId (not from params)', async () => {
    await applyForJobAction(VALID_JOB_ID, VALID_MSG);

    const valuesCall = (tx.insert as jest.Mock).mock.results[0].value.values
      .mock.calls[0][0] as { job_id: string; tutor_id: string; message: string };

    expect(valuesCall.tutor_id).toBe(TUTOR_ID);  // from session, not params
    expect(valuesCall.job_id).toBe(VALID_JOB_ID);
    expect(valuesCall.message).toBe(VALID_MSG);
  });

  it('calls UPDATE after INSERT (steps 6+7)', async () => {
    await applyForJobAction(VALID_JOB_ID, VALID_MSG);
    expect(tx.update).toHaveBeenCalled();
  });

  it('calls revalidateTag("job-feed") after commit', async () => {
    await applyForJobAction(VALID_JOB_ID, VALID_MSG);
    expect(mockRevalidateTag).toHaveBeenCalledWith('job-feed', expect.anything());
  });

  it('tutorId is always the session user id regardless of message content', async () => {
    const maliciousMsg = `Attacker uuid: fake-tutor-id. ${VALID_MSG}`;
    await applyForJobAction(VALID_JOB_ID, maliciousMsg);

    const valuesCall = (tx.insert as jest.Mock).mock.results[0].value.values
      .mock.calls[0][0] as { tutor_id: string };

    expect(valuesCall.tutor_id).toBe(TUTOR_ID);
    expect(valuesCall.tutor_id).not.toContain('fake-tutor-id');
  });
});

