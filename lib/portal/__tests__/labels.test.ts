import { budget, taka, CLASS_LEVEL_LABEL, CLASS_LEVELS, CURRICULUM_LABEL, CURRICULUMS } from '../labels';

describe('money formatting', () => {
  it('formats taka with thousands separators', () => {
    expect(taka(4500)).toBe('৳4,500');
    expect(taka(null)).toBe('—');
  });

  it('describes a budget range in plain words', () => {
    expect(budget(3000, 4500)).toBe('৳3,000 – ৳4,500');
    expect(budget(3000, 3000)).toBe('৳3,000');
    expect(budget(3000, null)).toBe('from ৳3,000');
    expect(budget(null, 4500)).toBe('up to ৳4,500');
    expect(budget(null, null)).toBe('Negotiable');
  });
});

describe('enum labels', () => {
  // The values come from the database enums (via db/schema); every one needs
  // a label, or the screens would show a raw value like "o_level".
  it('has a label for every class level', () => {
    for (const level of CLASS_LEVELS) expect(CLASS_LEVEL_LABEL[level]).toBeTruthy();
  });
  it('has a label for every curriculum', () => {
    for (const c of CURRICULUMS) expect(CURRICULUM_LABEL[c]).toBeTruthy();
  });
});
