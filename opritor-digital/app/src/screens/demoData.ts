import type { Project } from '../domain/types';
import { newPart } from '../store/data';

/** Sample kitchen-cabinet project used for onboarding/demo. */
export const DEMO_PROJECT = (): Partial<Project> => ({
  name: 'Corp bucătărie 60',
  client: 'Atelier Demo SRL',
  material: 'PAL Egger W1000',
  thickness: 18,
  notes: 'Cant ABS 2 mm pe fețe vizibile',
  dimensionMode: 'final',
  stock: [
    { id: 's1', length: 2800, quantity: null, price: 145, label: 'Fâșie 2800' },
    { id: 's2', length: 2440, quantity: 4, price: 128, label: 'Fâșie 2440' },
  ],
  parts: [
    newPart({ name: 'Lateral', length: 720, width: 560, quantity: 2, bandA: 2, bandB: 0, priority: 1, grain: '↕' }),
    newPart({ name: 'Blat jos', length: 564, width: 560, quantity: 1, bandA: 2, bandB: 2, priority: 2 }),
    newPart({ name: 'Raft', length: 562, width: 520, quantity: 2, bandA: 2, bandB: 2, priority: 3 }),
    newPart({ name: 'Traversă', length: 564, width: 100, quantity: 2, bandA: 0, bandB: 0, priority: 3 }),
    newPart({ name: 'Ușă', length: 716, width: 596, quantity: 1, bandA: 2, bandB: 2, priority: 2, grain: '↕' }),
    newPart({ name: 'Plintă', length: 596, width: 100, quantity: 1, bandA: 0.8, bandB: 0.8, priority: 4 }),
  ],
});
