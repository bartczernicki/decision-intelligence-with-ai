// Bind only to the interactive cinematic surface, never to a global target.
export function bindActivation(target, callback) {
  const ignored = event => event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
    target.getAttribute?.('aria-disabled') === 'true';

  const click = event => {
    if (ignored(event) || (event.button !== undefined && event.button !== 0)) return;
    callback(event);
  };
  const keydown = event => {
    if (ignored(event) || (event.key !== 'Enter' && event.key !== ' ')) return;
    // Suppress scrolling and native keyboard-generated clicks so one key press
    // causes one activation, including when the target is a native button.
    event.preventDefault();
    if (event.repeat) return;
    callback(event);
  };

  target.addEventListener('click', click);
  target.addEventListener('keydown', keydown);
  return () => {
    target.removeEventListener('click', click);
    target.removeEventListener('keydown', keydown);
  };
}
