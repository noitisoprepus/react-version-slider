const parentOrigin = new URL(import.meta.url).searchParams.get('parent');

if (window.parent !== window && parentOrigin) {
  window.parent.postMessage({ type: 'react-version-slider:ready' }, parentOrigin);
}
