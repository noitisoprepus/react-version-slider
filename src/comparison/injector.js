import { connectFrame } from './bridge.js';
import { syncRoute } from './route.js';

const parentOrigin = new URL(import.meta.url).searchParams.get('parent');
export const bridge = window.parent !== window && parentOrigin ? connectFrame(parentOrigin) : null;

if (bridge) {
  syncRoute(bridge);
  window.parent.postMessage({ type: 'react-version-slider:ready' }, parentOrigin);
}
