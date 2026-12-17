import {DEFAULT_SETTINGS, sanitizeSettings} from '@/data/settings';

describe('settings sanitizeSettings', () => {
  it('uses defaults for empty input', () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('normalizes ints within bounds', () => {
    const s = sanitizeSettings({retryTimes: 99, imageThreads: -5});
    expect(s.retryTimes).toBe(10);
    expect(s.imageThreads).toBe(0);
  });

  it('normalizes non-numeric to fallback', () => {
    expect(sanitizeSettings({retryTimes: NaN}).retryTimes).toBe(3);
  });

  it('trims path and proxy', () => {
    const s = sanitizeSettings({downloadPath: '  x/y  ', proxy: ' 1.2.3.4:8080 '});
    expect(s.downloadPath).toBe('x/y');
    expect(s.proxy).toBe('1.2.3.4:8080');
  });

  it('sanitizes whitelist tags and rejects hard-blocked keywords', () => {
    const s = sanitizeSettings({
      whitelistTags: [' 校园 ', '校园', 'AI绘图', '', 'NTR'],
    });
    expect(s.whitelistTags).toEqual(['校园', 'NTR']);
  });

  it('defaults whitelist to empty', () => {
    expect(sanitizeSettings({}).whitelistTags).toEqual([]);
  });

  it('bounds reader brightness and normalizes new display defaults', () => {
    const low = sanitizeSettings({readerBrightness: 0.1, readerDirection: 'rtl'});
    expect(low.readerBrightness).toBe(0.35);
    expect(low.readerDirection).toBe('rtl');
    expect(low.readerTapZones).toBe(true);
    expect(low.readerKeepAwake).toBe(false);
    expect(sanitizeSettings({textScale: 'xlarge'}).textScale).toBe('xlarge');
    expect(sanitizeSettings({readerBrightness: 9}).readerBrightness).toBe(1);
  });
});
