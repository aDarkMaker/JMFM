import {describe, expect, test} from 'bun:test';
import {mockCapacitorCore, type HttpClientGet} from './helpers/capacitor';

function stubHttp(get: HttpClientGet): void {
  mockCapacitorCore({
    Capacitor: {isNativePlatform: () => true},
    CapacitorHttp: {get},
  });
}

describe('updateFetchJson on native', () => {
  test('accepts object responses returned by CapacitorHttp', async () => {
    stubHttp(async () => ({status: 200, data: {version: '2.0.0', tag: 'v2.0.0'}}) as never);

    const {updateFetchJson} = await import('@/core/update/http');
    const result = await updateFetchJson<{version: string; tag: string}>(
      'https://example.com/version.json'
    );
    expect(result).toEqual({version: '2.0.0', tag: 'v2.0.0'});
  });

  test('parses string payloads as JSON', async () => {
    stubHttp(async () => ({status: 200, data: '{"version":"1.0.0"}'}) as never);

    const {updateFetchJson} = await import('@/core/update/http');
    const result = await updateFetchJson<{version: string}>('https://example.com/version.json');
    expect(result).toEqual({version: '1.0.0'});
  });
});
