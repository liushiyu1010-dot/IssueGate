(function installArchitectureFocus(global) {
  const selector = '[data-arch-node]';
  const bound = new WeakSet();

  function nodeFor(target) {
    return target?.closest?.(selector) || null;
  }

  function focus(root, target) {
    const node = nodeFor(target);
    if (!node || !root.contains(node)) return false;
    root.dataset.focus = node.dataset.archNode;
    return true;
  }

  function clear(root) {
    root.removeAttribute('data-focus');
  }

  function bind(root) {
    if (!root || bound.has(root)) return root;
    bound.add(root);

    root.addEventListener('pointerover', event => {
      const next = nodeFor(event.target);
      const previous = nodeFor(event.relatedTarget);
      if (next && next !== previous) focus(root, next);
    });
    root.addEventListener('pointerout', event => {
      const next = nodeFor(event.relatedTarget);
      if (next && root.contains(next)) focus(root, next);
      else clear(root);
    });
    root.addEventListener('focusin', event => focus(root, event.target));
    root.addEventListener('focusout', event => {
      if (!focus(root, event.relatedTarget)) clear(root);
    });
    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !root.hasAttribute('data-focus')) return;
      clear(root);
      event.preventDefault();
    });

    return root;
  }

  const api = { bind };
  global.IssueGateArchitectureFocus = api;

  if (typeof document !== 'undefined') {
    document.querySelectorAll('.arch-canvas').forEach(bind);
  }
})(globalThis);
