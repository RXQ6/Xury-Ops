import { describe, expect, it } from 'vitest';
import { formatCsv } from '../src/features/commerce/csv';
import { esc } from '../src/lib/html';
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from '../src/lib/storage';

describe('html escaping helper', () => {
  it('escapes all HTML special characters', () => {
    expect(esc(`<img src="x" onerror='alert(1)&2'>`)).toBe(
      '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&amp;2&#39;&gt;',
    );
  });
});

describe('safe storage helpers', () => {
  it('does not throw when browser storage is unavailable', () => {
    expect(readLocalStorage('missing-key')).toBeNull();
    expect(() => writeLocalStorage('missing-key', 'value')).not.toThrow();
    expect(() => removeLocalStorage('missing-key')).not.toThrow();
  });
});

describe('csv export formula neutralization', () => {
  it('prefixes spreadsheet formula starters and escapes quotes', () => {
    const out = formatCsv([
      ['名称', '金额'],
      ['=SUM(A1:A2)', 120],
      ['+cmd|"calc"', '-10'],
      ['@evil', 'a"b'],
    ]);
    expect(out).toBe(
      [
        '"名称","金额"',
        `"'=SUM(A1:A2)","120"`,
        `"'+cmd|""calc""","'-10"`,
        `"'@evil","a""b"`,
      ].join('\r\n'),
    );
  });
});
