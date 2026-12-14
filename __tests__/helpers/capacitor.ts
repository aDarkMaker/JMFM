/** Capacitor / SAF stubs must spread the real module; Bun mock.module leaks across files in one process. */
import * as realCore from '@capacitor/core';
import * as realFilesystem from '@capacitor/filesystem';
import * as realSafStorage from '@/core/fs/saf/safStorage';
import {mock} from 'bun:test';

type CoreOverrides = Omit<Partial<typeof realCore>, 'Capacitor' | 'CapacitorHttp'> & {
  Capacitor?: Partial<typeof realCore.Capacitor>;
  CapacitorHttp?: Partial<typeof realCore.CapacitorHttp>;
};

type FilesystemOverrides = Omit<Partial<typeof realFilesystem>, 'Filesystem'> & {
  Filesystem?: Partial<typeof realFilesystem.Filesystem>;
};

export type HttpClientGet = typeof realCore.CapacitorHttp.get;

export function mockCapacitorCore(overrides: CoreOverrides = {}): void {
  const {Capacitor: capacitor, CapacitorHttp: http, ...rest} = overrides;
  mock.module('@capacitor/core', () => ({
    ...realCore,
    ...rest,
    Capacitor: {...realCore.Capacitor, ...capacitor},
    ...(http ? {CapacitorHttp: {...realCore.CapacitorHttp, ...http}} : {}),
  }));
}

export function mockCapacitorFilesystem(overrides: FilesystemOverrides = {}): void {
  const {Filesystem: filesystem, ...rest} = overrides;
  mock.module('@capacitor/filesystem', () => ({
    ...realFilesystem,
    ...rest,
    Filesystem: {...realFilesystem.Filesystem, ...filesystem},
  }));
}

export function mockSafStorage(overrides: Partial<typeof realSafStorage> = {}): void {
  mock.module('@/core/fs/saf/safStorage', () => ({
    ...realSafStorage,
    ...overrides,
  }));
}
