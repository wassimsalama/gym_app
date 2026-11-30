/**
 * RQ1, Section A: input space partitioning with Base Choice Coverage.
 *
 * Each describe block is one function from study/rq1-test-requirements.md,
 * section A. Its first test is the base choice (every characteristic at its
 * base block); every other test changes exactly one characteristic to one
 * non-base block. Test names carry the requirement ID from that table.
 *
 * Expected values were worked out independently of the code (by hand, checked
 * with plain arithmetic): 1 kg = 2.2046226218487757 lb.
 */
import { checkMacros, parseWholeNumber } from '@/lib/macros';
import { describeWait, recordFailure, recordSuccess, secondsRemaining } from '@/lib/loginThrottle';
import {
  formatDelta,
  formatWeight,
  fromKg,
  parseReps,
  parseWeightInput,
  stepKg,
  stepReps,
  toKg,
} from '@/lib/units';

describe('A1 parseWeightInput(raw, unit)', () => {
  // Characteristics: number format | sign | parseability | unit
  // Base: plain decimal | positive | numeric | kg
  test('A1-base: "80.5" in kg is 80.5 kg', () => {
    expect(parseWeightInput('80.5', 'kg')).toBe(80.5);
  });
  test('A1-format-comma: a comma decimal "80,5" reads as 80.5', () => {
    expect(parseWeightInput('80,5', 'kg')).toBe(80.5);
  });
  test('A1-format-padded: surrounding spaces are ignored', () => {
    expect(parseWeightInput('  80.5 ', 'kg')).toBe(80.5);
  });
  test('A1-format-integer: "80" is 80 kg', () => {
    expect(parseWeightInput('80', 'kg')).toBe(80);
  });
  test('A1-sign-zero: "0" is rejected', () => {
    expect(parseWeightInput('0', 'kg')).toBeNull();
  });
  test('A1-sign-negative: "-5" is rejected', () => {
    expect(parseWeightInput('-5', 'kg')).toBeNull();
  });
  test('A1-parse-empty: "" is rejected', () => {
    expect(parseWeightInput('', 'kg')).toBeNull();
  });
  test('A1-parse-blank: whitespace only is rejected', () => {
    expect(parseWeightInput('   ', 'kg')).toBeNull();
  });
  test('A1-parse-text: "abc" is rejected', () => {
    expect(parseWeightInput('abc', 'kg')).toBeNull();
  });
  test('A1-parse-nonfinite: "Infinity" is rejected', () => {
    expect(parseWeightInput('Infinity', 'kg')).toBeNull();
  });
  test('A1-unit-lb: "80.5" in lb is 36.514 kg (3 decimals)', () => {
    expect(parseWeightInput('80.5', 'lb')).toBe(36.514);
  });
});

describe('A2 toKg / fromKg (unit conversion)', () => {
  // Characteristics: direction | unit. Base: into kg | lb
  test('A2-base: 100 lb is 45.359237 kg', () => {
    expect(toKg(100, 'lb')).toBeCloseTo(45.359237, 9);
  });
  test('A2-direction-out: 100 kg is 220.462 lb', () => {
    expect(fromKg(100, 'lb')).toBeCloseTo(220.46226218487757, 9);
  });
  test('A2-unit-kg: kg passes through unchanged', () => {
    expect(toKg(83.7, 'kg')).toBe(83.7);
  });
});

describe('A3 formatWeight(kg, unit, options)', () => {
  // Characteristics: value kind | unit | decimals | withUnit
  // Base: non-integer after rounding | kg | default (1) | default (true)
  test('A3-base: 84.12 kg shows "84.1 kg"', () => {
    expect(formatWeight(84.12, 'kg')).toBe('84.1 kg');
  });
  test('A3-value-integer: a whole number drops the decimal, "80 kg"', () => {
    expect(formatWeight(80, 'kg')).toBe('80 kg');
  });
  test('A3-value-null: null shows "—"', () => {
    expect(formatWeight(null, 'kg')).toBe('—');
  });
  test('A3-value-undefined: undefined shows "—"', () => {
    expect(formatWeight(undefined, 'kg')).toBe('—');
  });
  test('A3-value-nan: NaN shows "—"', () => {
    expect(formatWeight(Number.NaN, 'kg')).toBe('—');
  });
  test('A3-unit-lb: 84.12 kg shows "185.5 lb"', () => {
    expect(formatWeight(84.12, 'lb')).toBe('185.5 lb');
  });
  test('A3-decimals-2: two decimals shows "84.12 kg"', () => {
    expect(formatWeight(84.12, 'kg', { decimals: 2 })).toBe('84.12 kg');
  });
  test('A3-withUnit-false: no unit shows "84.1"', () => {
    expect(formatWeight(84.12, 'kg', { withUnit: false })).toBe('84.1');
  });
});

describe('A4 formatDelta(deltaKg, unit)', () => {
  // Characteristics: sign after rounding | presence | unit
  // Base: positive | number | kg
  test('A4-base: +0.84 kg shows "+0.8 kg"', () => {
    expect(formatDelta(0.84, 'kg')).toBe('+0.8 kg');
  });
  test('A4-sign-negative: −1.26 kg shows "−1.3 kg" with a true minus sign', () => {
    expect(formatDelta(-1.26, 'kg')).toBe('−1.3 kg');
  });
  test('A4-sign-zero: 0 shows "0 kg", unsigned', () => {
    expect(formatDelta(0, 'kg')).toBe('0 kg');
  });
  test('A4-sign-rounds-to-zero: 0.04 kg rounds to "0 kg"', () => {
    expect(formatDelta(0.04, 'kg')).toBe('0 kg');
  });
  test('A4-presence-null: null shows "—"', () => {
    expect(formatDelta(null, 'kg')).toBe('—');
  });
  test('A4-presence-undefined: undefined shows "—"', () => {
    expect(formatDelta(undefined, 'kg')).toBe('—');
  });
  test('A4-presence-nan: NaN shows "—"', () => {
    expect(formatDelta(Number.NaN, 'kg')).toBe('—');
  });
  test('A4-unit-lb: +0.84 kg is +1.85 lb, shown "+1.9 lb"', () => {
    expect(formatDelta(0.84, 'lb')).toBe('+1.9 lb');
  });
});

describe('A5 stepKg(kg, direction, unit)', () => {
  // Characteristics: direction | unit | where the step lands
  // Base: up | kg | above zero
  test('A5-base: 80 kg up one step is 81.25 kg', () => {
    expect(stepKg(80, 1, 'kg')).toBe(81.25);
  });
  test('A5-direction-down: 80 kg down one step is 78.75 kg', () => {
    expect(stepKg(80, -1, 'kg')).toBe(78.75);
  });
  test('A5-unit-lb: 80 kg up 2.5 lb is 81.134 kg', () => {
    expect(stepKg(80, 1, 'lb')).toBe(81.134);
  });
  test('A5-lands-below-zero: a step below zero stops at 0', () => {
    expect(stepKg(1, -1, 'kg')).toBe(0);
  });
});

describe('A6 parseReps(raw)', () => {
  // Characteristics: range | format | parseability
  // Base: inside 1..100 | integer | numeric
  test('A6-base: "8" is 8 reps', () => {
    expect(parseReps('8')).toBe(8);
  });
  test('A6-range-below: "0" is rejected', () => {
    expect(parseReps('0')).toBeNull();
  });
  test('A6-range-min: "1" is accepted', () => {
    expect(parseReps('1')).toBe(1);
  });
  test('A6-range-max: "100" is accepted', () => {
    expect(parseReps('100')).toBe(100);
  });
  test('A6-range-above: "101" is rejected', () => {
    expect(parseReps('101')).toBeNull();
  });
  test('A6-format-decimal: "8.6" rounds to 9', () => {
    expect(parseReps('8.6')).toBe(9);
  });
  test('A6-format-padded: " 8 " is 8', () => {
    expect(parseReps(' 8 ')).toBe(8);
  });
  test('A6-parse-text: "x" is rejected', () => {
    expect(parseReps('x')).toBeNull();
  });
  test('A6-parse-empty: "" is rejected', () => {
    expect(parseReps('')).toBeNull();
  });
});

describe('A7 stepReps(reps, direction)', () => {
  // Characteristics: direction | where the step lands. Base: up | inside 1..100
  test('A7-base: 8 up is 9', () => {
    expect(stepReps(8, 1)).toBe(9);
  });
  test('A7-direction-down: 8 down is 7', () => {
    expect(stepReps(8, -1)).toBe(7);
  });
  test('A7-lands-below-1: 1 down stays 1', () => {
    expect(stepReps(1, -1)).toBe(1);
  });
  test('A7-lands-above-100: 100 up stays 100', () => {
    expect(stepReps(100, 1)).toBe(100);
  });
});

describe('A8 parseWholeNumber(raw, max)', () => {
  // Characteristics: value vs limits | parseability | format | field limit
  // Base: inside 0..max | numeric | integer | calories (max 20,000)
  test('A8-base: "2500" calories is 2500', () => {
    expect(parseWholeNumber('2500', 20_000)).toBe(2500);
  });
  test('A8-value-negative: "-1" is rejected', () => {
    expect(parseWholeNumber('-1', 20_000)).toBeNull();
  });
  test('A8-value-zero: "0" is accepted', () => {
    expect(parseWholeNumber('0', 20_000)).toBe(0);
  });
  test('A8-value-at-max: "20000" is accepted', () => {
    expect(parseWholeNumber('20000', 20_000)).toBe(20_000);
  });
  test('A8-value-above-max: "20001" is rejected', () => {
    expect(parseWholeNumber('20001', 20_000)).toBeNull();
  });
  test('A8-parse-empty: "" is rejected', () => {
    expect(parseWholeNumber('', 20_000)).toBeNull();
  });
  test('A8-parse-blank: whitespace only is rejected', () => {
    expect(parseWholeNumber('   ', 20_000)).toBeNull();
  });
  test('A8-parse-text: "abc" is rejected', () => {
    expect(parseWholeNumber('abc', 20_000)).toBeNull();
  });
  test('A8-format-decimal: "2500.6" rounds to 2501', () => {
    expect(parseWholeNumber('2500.6', 20_000)).toBe(2501);
  });
  test('A8-format-padded: " 2500 " is 2500', () => {
    expect(parseWholeNumber(' 2500 ', 20_000)).toBe(2500);
  });
  test('A8-limit-macro: a macro field (max 10,000) rejects "10001"', () => {
    expect(parseWholeNumber('10001', 10_000)).toBeNull();
  });
});

describe('A9 checkMacros(calories, protein, carbs, fat)', () => {
  // Characteristics: calories | macros filled in | agreement with 4P+4C+9F
  // Base: positive | all three | within 10%
  // Base macros 150 P / 200 C / 67 F: 600 + 800 + 603 = 2003 kcal.
  test('A9-base: 2000 kcal against 2003 computed is not a mismatch', () => {
    const result = checkMacros(2000, 150, 200, 67);
    expect(result).not.toBeNull();
    expect(result!.computed).toBe(2003);
    expect(result!.entered).toBe(2000);
    expect(result!.drift).toBeCloseTo(-0.0014977, 6);
    expect(result!.mismatched).toBe(false);
  });
  test('A9-calories-zero: 0 kcal gives no check', () => {
    expect(checkMacros(0, 150, 200, 67)).toBeNull();
  });
  test('A9-calories-negative: −100 kcal gives no check', () => {
    expect(checkMacros(-100, 150, 200, 67)).toBeNull();
  });
  test('A9-calories-null: no calories gives no check', () => {
    expect(checkMacros(null, 150, 200, 67)).toBeNull();
  });
  test('A9-macros-some: protein missing counts as 0 (1403 kcal), a mismatch', () => {
    const result = checkMacros(2000, null, 200, 67);
    expect(result!.computed).toBe(1403);
    expect(result!.drift).toBeCloseTo(0.4255167, 6);
    expect(result!.mismatched).toBe(true);
  });
  test('A9-macros-none: no macros gives no check', () => {
    expect(checkMacros(2000, null, null, null)).toBeNull();
  });
  test('A9-macros-zero: macros that add up to 0 kcal give no check', () => {
    expect(checkMacros(2000, 0, 0, 0)).toBeNull();
  });
  test('A9-agreement-over: 2204 kcal is 10.03% over 2003, a mismatch', () => {
    const result = checkMacros(2204, 150, 200, 67);
    expect(result!.drift).toBeCloseTo(0.1003495, 6);
    expect(result!.mismatched).toBe(true);
  });
  test('A9-agreement-under: 1800 kcal is 10.13% under 2003, a mismatch', () => {
    const result = checkMacros(1800, 150, 200, 67);
    expect(result!.drift).toBeCloseTo(-0.101348, 6);
    expect(result!.mismatched).toBe(true);
  });
});

describe('A10 login throttle: recordFailure / secondsRemaining / recordSuccess', () => {
  // Characteristics: failures so far | email form. Base: within the 4 free
  // attempts | already normalised. Backoff after the 4th: 30, 60, 300, 900 s,
  // the last repeating.
  const email = 'lifter@example.com';
  const now = new Date('2026-11-30T12:00:00Z').getTime();

  beforeEach(() => {
    window.localStorage.clear();
    jest.spyOn(Date, 'now').mockReturnValue(now);
  });
  afterEach(() => jest.restoreAllMocks());

  const failTimes = (n: number, address = email) => {
    let wait = 0;
    for (let i = 0; i < n; i += 1) wait = recordFailure(address);
    return wait;
  };

  test('A10-base: the 1st failure imposes no wait', () => {
    expect(failTimes(1)).toBe(0);
    expect(secondsRemaining(email)).toBe(0);
  });
  test('A10-failures-4th: the 4th failure is still free', () => {
    expect(failTimes(4)).toBe(0);
  });
  test('A10-failures-5th: the 5th failure locks for 30 s', () => {
    expect(failTimes(5)).toBe(30);
    expect(secondsRemaining(email)).toBe(30);
  });
  test('A10-failures-6th: the 6th failure locks for 60 s', () => {
    expect(failTimes(6)).toBe(60);
  });
  test('A10-failures-7th: the 7th failure locks for 300 s', () => {
    expect(failTimes(7)).toBe(300);
  });
  test('A10-failures-8th: the 8th failure locks for 900 s', () => {
    expect(failTimes(8)).toBe(900);
  });
  test('A10-failures-9th: the cap repeats, 900 s again', () => {
    expect(failTimes(9)).toBe(900);
  });
  test('A10-email-unnormalised: case and spaces count as the same address', () => {
    failTimes(4, email);
    expect(recordFailure('  LIFTER@Example.com ')).toBe(30);
  });
  test('A10-success-clears: a success resets the count', () => {
    failTimes(5);
    recordSuccess(email);
    expect(secondsRemaining(email)).toBe(0);
    expect(recordFailure(email)).toBe(0);
  });
  test('A10-lock-expires: the wait counts down with the clock', () => {
    failTimes(5);
    jest.spyOn(Date, 'now').mockReturnValue(now + 12_000);
    expect(secondsRemaining(email)).toBe(18);
    jest.spyOn(Date, 'now').mockReturnValue(now + 31_000);
    expect(secondsRemaining(email)).toBe(0);
  });
});

describe('A11 describeWait(seconds)', () => {
  // Characteristic: size of the wait. Base: 2..59 seconds
  test('A11-base: 30 is "30 seconds"', () => {
    expect(describeWait(30)).toBe('30 seconds');
  });
  test('A11-singular: 1 is "1 second"', () => {
    expect(describeWait(1)).toBe('1 second');
  });
  test('A11-exact-minute: 60 is "1 minute"', () => {
    expect(describeWait(60)).toBe('1 minute');
  });
  test('A11-over-a-minute: 61 rounds up to "2 minutes"', () => {
    expect(describeWait(61)).toBe('2 minutes');
  });
  test('A11-largest-step: 900 is "15 minutes"', () => {
    expect(describeWait(900)).toBe('15 minutes');
  });
});
