import {describe, expect, test} from 'bun:test';
import {
  DEV_PROXY_PATH,
  devProxyUrl,
  isAllowedProxyHost,
} from '@/core/net/dev-proxy';

describe('isAllowedProxyHost', () => {
  test('accepts API, CDN and domain-server hosts', () => {
    expect(isAllowedProxyHost('www.cdnaspa.vip')).toBe(true);
    expect(isAllowedProxyHost('cdn-msp.jmapiproxy1.cc')).toBe(true);
    expect(isAllowedProxyHost('rup4a04-c01.tos-ap-southeast-1.bytepluses.com')).toBe(true);
  });

  test('accepts CDN mirror sub-domains', () => {
    expect(isAllowedProxyHost('cdn-msp2.jmapiproxy2.cc')).toBe(true);
    expect(isAllowedProxyHost('cdn-msp3.jmapinodeudzn.net')).toBe(true);
  });

  test('rejects unrelated hosts', () => {
    expect(isAllowedProxyHost('example.com')).toBe(false);
    expect(isAllowedProxyHost('evil-cdnaspa.vip.example.com')).toBe(false);
  });
});

describe('devProxyUrl', () => {
  test('rewrites an allowlisted absolute URL', () => {
    const out = devProxyUrl('https://cdn-msp.jmapiproxy1.cc/media/albums/1_3x4.jpg');
    expect(out.startsWith(DEV_PROXY_PATH)).toBe(true);
    expect(out).toContain(encodeURIComponent('https://cdn-msp.jmapiproxy1.cc'));
  });

  test('leaves non-http schemes and unknown hosts untouched', () => {
    expect(devProxyUrl('blob:https://localhost/abc')).toBe('blob:https://localhost/abc');
    expect(devProxyUrl('data:image/png;base64,AA')).toBe('data:image/png;base64,AA');
    expect(devProxyUrl('https://example.com/x.jpg')).toBe('https://example.com/x.jpg');
  });

  test('ignores unparsable input', () => {
    expect(devProxyUrl('not a url')).toBe('not a url');
  });
});
