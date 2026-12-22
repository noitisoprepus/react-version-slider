import { connectFrame } from './bridge.js';
import { syncRoute } from './route.js';
import { syncScroll } from './scroll.js';

const parentOrigin = new URL(import.meta.url).searchParams.get('parent');
export const bridge = window.parent !== window && parentOrigin ? connectFrame(parentOrigin) : null;

if (bridge) {
  syncRoute(bridge);
  syncScroll(bridge);
  window.parent.postMessage({ type: 'react-version-slider:ready' }, parentOrigin);
}
