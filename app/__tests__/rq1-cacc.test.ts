/**
 * RQ1, Section B: logic coverage with Correlated Active Clause Coverage
 * (frontend predicates P1–P11 in study/rq1-test-requirements.md).
 *
 * For each predicate, each clause in turn is the major clause. The minor
 * clauses are fixed so the major clause determines the predicate: for an OR,
 * every other clause false; for an AND, every other clause true. Then one test
 * makes the major clause true and one makes it false, and the predicate's value
 * flips with it. In an all-OR or all-AND predicate the "every clause false"
 * (or "every clause true") test is the shared false (or true) half of every
 * pair, so n clauses need n + 1 tests.
 */
import type { WeightSeriesPoint } from '@/lib/api';
import { isServerFault } from '@/lib/auth';
import { driftFromBaselineKg } from '@/lib/goalState';
import { ApiError } from '@/lib/http';
import { checkMacros, parseWholeNumber } from '@/lib/macros';
import { sliceSeries, unavailableRanges } from '@/lib/ranges';
import { formatWeight, parseReps, parseWeightInput } from '@/lib/units';

describe('P1 isServerFault: status undefined (a) || 0 (b) || 429 (c) || >= 500 (d)', () => {
  // Guard clauses before the predicate: null error → false; the retryable
  // fetch error class → true whatever its status.
  test('P1-all-false: 400 is a real rejection, not a server fault', () => {
    expect(isServerFault({ name: 'AuthApiError', status: 400 })).toBe(false);
  });
  test('P1-a: no status (request never answered) is a server fault', () => {
    expect(isServerFault({ name: 'AuthApiError' })).toBe(true);
  });
  test('P1-b: status 0 is a server fault', () => {
    expect(isServerFault({ name: 'AuthApiError', status: 0 })).toBe(true);
  });
  test('P1-c: status 429 is a server fault', () => {
    expect(isServerFault({ name: 'AuthApiError', status: 429 })).toBe(true);
  });
  test('P1-d: status 500 is a server fault', () => {
    expect(isServerFault({ name: 'AuthApiError', status: 500 })).toBe(true);
  });
  test('P1-d-boundary: 499 is not', () => {
    expect(isServerFault({ name: 'AuthApiError', status: 499 })).toBe(false);
  });
  test('P1-guard-null: no error is not a fault', () => {
    expect(isServerFault(null)).toBe(false);
  });
  test('P1-guard-retryable: AuthRetryableFetchError is a fault even with a 4xx status', () => {
    expect(isServerFault({ name: 'AuthRetryableFetchError', status: 400 })).toBe(true);
  });
});

describe('P2 parseWeightInput rejects: !finite (a) || <= 0 (b)', () => {
  test('P2-all-false: "5" is accepted', () => {
    expect(parseWeightInput('5', 'kg')).toBe(5);
  });
  test('P2-a: "abc" (not finite, not <= 0) is rejected', () => {
    expect(parseWeightInput('abc', 'kg')).toBeNull();
  });
  test('P2-b: "-1" (finite, <= 0) is rejected', () => {
    expect(parseWeightInput('-1', 'kg')).toBeNull();
  });
});

describe('P3 parseReps rejects: !finite (a) || < 1 (b) || > 100 (c)', () => {
  test('P3-all-false: "50" is accepted', () => {
    expect(parseReps('50')).toBe(50);
  });
  test('P3-a: "abc" is rejected', () => {
    expect(parseReps('abc')).toBeNull();
  });
  test('P3-b: "0" is rejected', () => {
    expect(parseReps('0')).toBeNull();
  });
  test('P3-c: "101" is rejected', () => {
    expect(parseReps('101')).toBeNull();
  });
});

describe('P4 formatWeight placeholder: null (a) || undefined (b) || NaN (c)', () => {
  test('P4-all-false: 80 is formatted', () => {
    expect(formatWeight(80, 'kg')).toBe('80 kg');
  });
  test('P4-a: null shows the placeholder', () => {
    expect(formatWeight(null, 'kg')).toBe('—');
  });
  test('P4-b: undefined shows the placeholder', () => {
    expect(formatWeight(undefined, 'kg')).toBe('—');
  });
  test('P4-c: NaN shows the placeholder', () => {
    expect(formatWeight(Number.NaN, 'kg')).toBe('—');
  });
});

describe('P5 checkMacros skips: calories null (a) || calories <= 0 (b)', () => {
  test('P5-all-false: 2000 kcal is checked', () => {
    expect(checkMacros(2000, 150, 200, 67)).not.toBeNull();
  });
  test('P5-a: null calories are skipped', () => {
    expect(checkMacros(null, 150, 200, 67)).toBeNull();
  });
  test('P5-b: 0 calories are skipped', () => {
    expect(checkMacros(0, 150, 200, 67)).toBeNull();
  });
});

describe('P6 checkMacros skips: protein null (a) && carbs null (b) && fat null (c)', () => {
  test('P6-all-true: no macros at all is skipped', () => {
    expect(checkMacros(2000, null, null, null)).toBeNull();
  });
  test('P6-a: protein alone (100 g = 400 kcal) is checked', () => {
    expect(checkMacros(2000, 100, null, null)?.computed).toBe(400);
  });
  test('P6-b: carbs alone (100 g = 400 kcal) is checked', () => {
    expect(checkMacros(2000, null, 100, null)?.computed).toBe(400);
  });
  test('P6-c: fat alone (100 g = 900 kcal) is checked', () => {
    expect(checkMacros(2000, null, null, 100)?.computed).toBe(900);
  });
});

describe('P7 parseWholeNumber rejects: !finite (a) || < 0 (b) || > max (c)', () => {
  test('P7-all-false: "50" with max 100 is accepted', () => {
    expect(parseWholeNumber('50', 100)).toBe(50);
  });
  test('P7-a: "abc" is rejected', () => {
    expect(parseWholeNumber('abc', 100)).toBeNull();
  });
  test('P7-b: "-1" is rejected', () => {
    expect(parseWholeNumber('-1', 100)).toBeNull();
  });
  test('P7-c: "101" is rejected', () => {
    expect(parseWholeNumber('101', 100)).toBeNull();
  });
});

describe('P8 driftFromBaselineKg wrong way: losing (L) ? drift > 0 (U) : drift < 0 (D)', () => {
  // As a predicate: (L && U) || (!L && D). Losing goal 90 → 80, gaining 70 → 80.
  const losing = { start_weight_kg: 90, goal_weight_kg: 80 };
  const gaining = { start_weight_kg: 70, goal_weight_kg: 80 };

  test('P8-L-true-U-true: losing and 2 kg above start is 2 kg the wrong way', () => {
    expect(driftFromBaselineKg(losing, 92)).toBe(2);
  });
  test('P8-L-true-U-false: losing and below start is on the way', () => {
    expect(driftFromBaselineKg(losing, 88)).toBeNull();
  });
  test('P8-L-false-D-true: gaining and 2 kg below start is 2 kg the wrong way', () => {
    expect(driftFromBaselineKg(gaining, 68)).toBe(2);
  });
  test('P8-L-false-D-false: gaining and above start is on the way', () => {
    expect(driftFromBaselineKg(gaining, 72)).toBeNull();
  });
  test('P8-L-active: the same +2 kg drift is wrong only when losing', () => {
    // drift +2 against each start: L decides the outcome on its own.
    expect(driftFromBaselineKg(losing, 92)).toBe(2);
    expect(driftFromBaselineKg({ start_weight_kg: 90, goal_weight_kg: 100 }, 92)).toBeNull();
  });
  test('P8-guard: no current weight gives null', () => {
    expect(driftFromBaselineKg(losing, null)).toBeNull();
    expect(driftFromBaselineKg(losing, undefined)).toBeNull();
  });
});

describe('P9 sliceSeries returns all: days null (a) || series empty (b)', () => {
  // 20 consecutive days, 2026-11-01 .. 2026-11-20.
  const series: WeightSeriesPoint[] = Array.from({ length: 20 }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    raw_kg: 80,
    smoothed_kg: 80,
  }));

  test('P9-all-false: 2 weeks keeps the last 14 days, 11-07 .. 11-20', () => {
    const slice = sliceSeries(series, '2W');
    expect(slice).toHaveLength(14);
    expect(slice[0].date).toBe('2026-11-07');
    expect(slice[13].date).toBe('2026-11-20');
  });
  test('P9-a: "All" returns the whole series', () => {
    expect(sliceSeries(series, 'ALL')).toHaveLength(20);
  });
  test('P9-b: an empty series returns empty', () => {
    expect(sliceSeries([], '2W')).toEqual([]);
  });
});

describe('P10 unavailableRanges: days !== null (a) && span < days / 2 (b)', () => {
  // Span of 10 days: 2W needs 7 (available), 1M needs 15 and 3M needs 45
  // (unavailable), All has no length (always available).
  const tenDays: WeightSeriesPoint[] = [
    { date: '2026-11-01', raw_kg: 80, smoothed_kg: 80 },
    { date: '2026-11-10', raw_kg: 79, smoothed_kg: 79.5 },
  ];

  test('P10-pairs: 1M (a true, b true) and 3M are out; 2W (b false) and All (a false) stay', () => {
    expect(unavailableRanges(tenDays)).toEqual(['1M', '3M']);
  });
  test('P10-guard: fewer than 2 points makes every span except All unavailable', () => {
    expect(unavailableRanges([tenDays[0]])).toEqual(['2W', '1M', '3M']);
  });
});

describe('P11 ApiError.isRetryable: 0 (a) || 408 (b) || 429 (c) || >= 500 (d)', () => {
  const retryable = (status: number) => new ApiError(status, 'x').isRetryable;

  test('P11-all-false: 400 is a permanent rejection', () => {
    expect(retryable(400)).toBe(false);
  });
  test('P11-a: 0 is retryable', () => {
    expect(retryable(0)).toBe(true);
  });
  test('P11-b: 408 is retryable', () => {
    expect(retryable(408)).toBe(true);
  });
  test('P11-c: 429 is retryable', () => {
    expect(retryable(429)).toBe(true);
  });
  test('P11-d: 503 is retryable', () => {
    expect(retryable(503)).toBe(true);
  });
  test('P11-d-boundary: 499 is not', () => {
    expect(retryable(499)).toBe(false);
  });
});
