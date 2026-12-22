const outgoingType = 'react-version-slider:event';
const incomingType = 'react-version-slider:apply';

export function connectParent(frames) {
  const endpoints = Array.from(frames, frame => ({ frame, origin: new URL(frame.dataset.src).origin }));
  let latestRoute;

  function apply(endpoint, kind, payload) {
    endpoint.frame.contentWindow.postMessage({ type: incomingType, kind, payload }, endpoint.origin);
  }

  window.addEventListener('message', event => {
    const source = endpoints.find(endpoint => endpoint.frame.contentWindow === event.source && endpoint.origin === event.origin);
    if (!source || event.data?.type !== outgoingType) return;

    const destination = endpoints.find(endpoint => endpoint !== source);
    const { kind, payload } = event.data;
    if (kind === 'ready' || kind === 'route') {
      if (typeof payload !== 'string' || !payload.startsWith('/')) return;
      const initial = !source.ready;
      source.ready = true;
      if (initial && source.frame.id === 'base') {
        if (latestRoute && latestRoute !== payload) apply(source, 'route', latestRoute);
        return;
      }
      if (latestRoute === payload) return;
      latestRoute = payload;
      if (destination.ready) apply(destination, 'route', payload);
    } else if (typeof kind === 'string') {
      apply(destination, kind, payload);
    }
  });

  for (const { frame } of endpoints) frame.src = frame.dataset.src;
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
