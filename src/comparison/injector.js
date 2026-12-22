import { connectFrame } from './bridge.js';

const parentOrigin = new URL(import.meta.url).searchParams.get('parent');
export const bridge = window.parent !== window && parentOrigin ? connectFrame(parentOrigin) : null;

if (bridge) {
  window.parent.postMessage({ type: 'react-version-slider:ready' }, parentOrigin);
}
