import {
  COLOMBO_UTC_OFFSET,
  colomboLocalToEpoch,
  colomboLocalToIso,
  isDeadlineReached,
} from './colombo-datetime';

describe('Colombo datetime helpers – MEAL-92 / MEAL-110', () => {
  it('uses the explicit Asia/Colombo UTC+05:30 offset', () => {
    expect(COLOMBO_UTC_OFFSET).toBe('+05:30');
  });

  it('serializes a datetime-local value with the +05:30 offset', () => {
    expect(colomboLocalToIso('2026-11-15T18:00')).toBe('2026-11-15T18:00:00+05:30');
  });

  it('keeps an explicitly entered seconds value', () => {
    expect(colomboLocalToIso('2026-11-15T18:00:45')).toBe('2026-11-15T18:00:45+05:30');
  });

  it('does not depend on the browser timezone', () => {
    expect(colomboLocalToEpoch('2026-11-15T18:00')).toBe(Date.parse('2026-11-15T12:30:00Z'));
  });

  it('resolves the same instant as the equivalent UTC value', () => {
    expect(colomboLocalToIso('2026-11-15T18:00')).toBe('2026-11-15T18:00:00+05:30');

    expect(colomboLocalToEpoch('2026-11-15T18:00')).toBe(
      colomboLocalToEpoch('2026-11-15T12:30')! + 5.5 * 60 * 60 * 1000,
    );
  });

  it.each([
    '',
    '2026-11-15',
    '2026-11-15T18',
    '2026-13-01T10:00',
    '2026-02-29T10:00',
    '2026-04-31T10:00',
    '2026-01-01T24:00',
    '2026-01-01T12:60',
    '2026-01-01T12:00:60',
    'not-a-date',
  ])('rejects the invalid local value %s', (value) => {
    expect(colomboLocalToIso(value)).toBeNull();
    expect(colomboLocalToEpoch(value)).toBeNull();
  });

  it('accepts a valid leap day', () => {
    expect(colomboLocalToIso('2028-02-29T10:00')).toBe('2028-02-29T10:00:00+05:30');
  });

  it('rejects a year zero or zero-padded month/day that overflows', () => {
    expect(colomboLocalToIso('0000-01-01T00:00')).toBeNull();
  });

  it('treats a deadline exactly at the current instant as expired', () => {
    const deadline = '2026-11-15T18:00:00+05:30';

    expect(isDeadlineReached(deadline, Date.parse(deadline))).toBe(true);
  });

  it('treats a future deadline as active and past deadline as expired', () => {
    const now = Date.parse('2026-11-15T12:00:00Z');

    expect(isDeadlineReached('2026-11-15T18:00:00+05:30', now)).toBe(false);

    expect(isDeadlineReached('2026-11-15T12:00:00+05:30', now)).toBe(true);
  });

  it('treats an invalid deadline as not publishable', () => {
    expect(isDeadlineReached('invalid')).toBe(true);
  });
});
