/** Pure download preflight rules shared by UI and tests. */

export const DOWNLOAD_FREE_SPACE_MARGIN_BYTES = 128 * 1024 * 1024;

export type DownloadPreflightBlocker = 'not-writable' | 'low-storage';

export interface DownloadPreflightInput {
  writable: boolean;
  freeBytes: number | null;
  marginBytes?: number;
}

export function evaluateDownloadPreflight({
  writable,
  freeBytes,
  marginBytes = DOWNLOAD_FREE_SPACE_MARGIN_BYTES,
}: DownloadPreflightInput): DownloadPreflightBlocker[] {
  const blockers: DownloadPreflightBlocker[] = [];
  if (!writable) {
    blockers.push('not-writable');
  }
  if (freeBytes != null && freeBytes < marginBytes) {
    blockers.push('low-storage');
  }
  return blockers;
}

export function isStorageFullError(error: unknown): boolean {
  const candidate = error as {message?: unknown; code?: unknown} | null;
  const text = `${String(candidate?.code ?? '')} ${String(candidate?.message ?? error ?? '')}`.toLowerCase();
  return (
    text.includes('enospc') ||
    text.includes('no space left') ||
    text.includes('not enough space') ||
    text.includes('disk full') ||
    text.includes('insufficient storage') ||
    text.includes('quota exceeded')
  );
}
