/** Registers the latest close handler and lock state without changing layer order. */
import {useEffect, useId, useRef} from 'react';
import {registerBackLayer} from './backLayer';

export interface UseBackLayerOptions {
  active: boolean;
  onClose: () => void;
  priority: number;
  locked?: boolean;
  id?: string;
}

export function useBackLayer({active, onClose, priority, locked = false, id}: UseBackLayerOptions): void {
  const generatedId = useId();
  const layerId = id ?? generatedId;
  const closeRef = useRef(onClose);
  const lockedRef = useRef(locked);
  closeRef.current = onClose;
  lockedRef.current = locked;

  useEffect(() => {
    if (!active) return;
    return registerBackLayer({
      id: layerId,
      priority,
      close: () => closeRef.current(),
      locked: () => lockedRef.current,
    });
  }, [active, layerId, priority]);
}
