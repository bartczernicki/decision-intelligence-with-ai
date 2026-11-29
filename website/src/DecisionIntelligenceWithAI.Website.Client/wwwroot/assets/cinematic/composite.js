// Decoration is a background layer, irrespective of its world-space depth.
// Panels then share a fresh depth buffer with each other, so they keep their
// normal 3D occlusion without allowing a route to cross a reading surface.
export function renderComposite(renderer, backgroundScene, panelScene, camera) {
  if (panelScene.background !== null) throw new Error('The cinematic panel scene must have no background.');
  const previousAutoClear = renderer.autoClear;
  try {
    renderer.autoClear = false;
    renderer.clear(true, true, true);
    renderer.render(backgroundScene, camera);
    renderer.clearDepth();
    renderer.render(panelScene, camera);
  } finally {
    renderer.autoClear = previousAutoClear;
  }
}
