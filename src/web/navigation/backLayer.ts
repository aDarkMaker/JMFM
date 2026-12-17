/** Priority-ordered back handlers shared by Android hardware back and modal surfaces. */

export interface BackLayer {
  id: string;
  priority: number;
  close: () => void;
  locked?: () => boolean;
}

interface Entry extends BackLayer {
  order: number;
  triggered: boolean;
}

const layers: Entry[] = [];
let nextOrder = 0;

export const BACK_PRIORITY = {
  nav: 10,
  reader: 20,
  modal: 30,
} as const;

export function registerBackLayer(layer: BackLayer): () => void {
  const entry: Entry = {...layer, order: ++nextOrder, triggered: false};
  layers.push(entry);
  return () => {
    const index = layers.indexOf(entry);
    if (index >= 0) {
      layers.splice(index, 1);
    }
  };
}

/** Returns whether a layer consumed back; locked layers still consume it. */
export function handleBack(): boolean {
  let top: Entry | undefined;
  for (const layer of layers) {
    if (!top || layer.priority > top.priority || (layer.priority === top.priority && layer.order > top.order)) {
      top = layer;
    }
  }
  if (!top) {
    return false;
  }
  if (top.triggered) {
    return true;
  }
  if (!top.locked?.()) {
    top.triggered = true;
    top.close();
  }
  return true;
}

export function backLayerCount(): number {
  return layers.length;
}

export function resetBackLayersForTests(): void {
  layers.length = 0;
  nextOrder = 0;
}
