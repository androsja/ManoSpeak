import {translate} from '../../i18n/I18n';
import {formatAccessDuration} from '../AccessTimeFormatter';

const es = (key: Parameters<typeof translate>[1], values?: Parameters<typeof translate>[2]) => (
  translate('es-CO', key, values)
);
const en = (key: Parameters<typeof translate>[1], values?: Parameters<typeof translate>[2]) => (
  translate('en-US', key, values)
);

describe('formatAccessDuration', () => {
  const spanishCases: Array<[number, string]> = [
    [0, '0 s'],
    [60, '60 s'],
    [61, '2 min'],
    [3_599, '60 min'],
    [3_600, '1 h'],
    [5_400, '1 h 30 min'],
    [86_400, '1 día'],
    [90_000, '1 día 1 h'],
  ];

  it.each(spanishCases)('formats %i seconds for Spanish as %s', (seconds, expected) => {
    expect(formatAccessDuration(seconds, es)).toBe(expected);
  });

  it('uses English unit names', () => {
    expect(formatAccessDuration(86_400, en)).toBe('1 day');
    expect(formatAccessDuration(172_800, en)).toBe('2 days');
    expect(formatAccessDuration(90_000, en)).toBe('1 day 1 h');
  });

  it('clamps invalid and negative durations to zero', () => {
    expect(formatAccessDuration(-1, es)).toBe('0 s');
    expect(formatAccessDuration(Number.NaN, es)).toBe('0 s');
  });
});
