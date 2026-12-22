const outgoingType = 'react-version-slider:event';
const incomingType = 'react-version-slider:apply';

export function connectParent(frames) {
  const endpoints = Array.from(frames, frame => ({ frame, origin: new URL(frame.src).origin }));

  window.addEventListener('message', event => {
    const source = endpoints.find(endpoint => endpoint.frame.contentWindow === event.source && endpoint.origin === event.origin);
    if (!source || event.data?.type !== outgoingType || typeof event.data.kind !== 'string') return;

    const destination = endpoints.find(endpoint => endpoint !== source);
    destination?.frame.contentWindow.postMessage({
      type: incomingType,
      kind: event.data.kind,
      payload: event.data.payload,
    }, destination.origin);
  });
}

export function connectFrame(parentOrigin) {
  const handlers = new Map();
  let applying = false;

  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== parentOrigin || event.data?.type !== incomingType) return;

    applying = true;
    try {
      handlers.get(event.data.kind)?.(event.data.payload);
    } finally {
      applying = false;
    }
  });

  return {
    on(kind, handler) {
      handlers.set(kind, handler);
    },
    send(kind, payload) {
      if (!applying) window.parent.postMessage({ type: outgoingType, kind, payload }, parentOrigin);
    },
  };
}
