// Images are optional: a failed or slow request must not prevent the text tour.
// This loader runs only after the player is visible and motion is permitted.
export function createStageImageLoader(stages, { createImage = () => new Image(), timeoutMs = 8000 } = {}) {
  const images = new Map();
  const pending = new Set();
  let disposed = false;

  const ready = Promise.all(stages.map(stage => new Promise(resolve => {
    let image;
    try { image = createImage(); }
    catch { resolve(); return; }

    let settled = false;
    let timer;
    function finish(loaded) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = image.onerror = null;
      pending.delete(cancel);
      if (!disposed && loaded && image.naturalWidth > 0 && image.naturalHeight > 0) images.set(stage.id, image);
      resolve();
    }
    function cancel() {
      finish(false);
      image.removeAttribute?.('src');
    }

    image.decoding = 'async';
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    pending.add(cancel);
    timer = setTimeout(cancel, timeoutMs);
    try { image.src = stage.image.src; }
    catch { cancel(); }
  }))).then(() => images);

  return {
    ready,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cancel of pending) cancel();
      pending.clear();
      images.clear();
    },
  };
}
