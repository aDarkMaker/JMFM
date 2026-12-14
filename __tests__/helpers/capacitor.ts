/** @capacitor/core stubs must keep the real exports; plugin packages call registerPlugin/WebPlugin at load time. */
import * as realCore from '@capacitor/core';
import * as realFilesystem from '@capacitor/filesystem';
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
