import { classTime, nowDhakaInput } from '../time';

describe('Dhaka time', () => {
  it('shows a time in Bangladesh time whatever the machine clock is', () => {
    // 10:30 UTC is 16:30 in Dhaka (UTC+6)
    expect(classTime('2026-12-06T10:30:00Z')).toMatch(/4:30\s?pm/i);
  });

  it('gives a datetime-local value in the right shape', () => {
    expect(nowDhakaInput()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it('is six hours ahead of UTC', () => {
    const utc = new Date().toISOString().slice(11, 13);
    const dhaka = nowDhakaInput().slice(11, 13);
    expect((Number(dhaka) - Number(utc) + 24) % 24).toBe(6);
  });
});
