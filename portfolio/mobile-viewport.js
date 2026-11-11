(() => {
  const viewport = document.querySelector('meta[name="viewport"]');
  if (!viewport) return;

  const originalContent = viewport.getAttribute('content') || 'width=device-width, initial-scale=1.0';
  const fixedCanvasContent = 'width=1440, initial-scale=1.0';
  const portraitCanvasClass = 'ig-fixed-portrait-canvas';
  const coarsePointer = window.matchMedia('(pointer: coarse)');

  const isPortrait = () => {
    const orientation = screen.orientation?.type;
    if (orientation) return orientation.startsWith('portrait');
    if (typeof window.orientation === 'number') return Math.abs(window.orientation) % 180 === 0;
    return screen.height > screen.width;
  };

  const updateViewport = () => {
    const useFixedCanvas = coarsePointer.matches && isPortrait();
    const content = useFixedCanvas ? fixedCanvasContent : originalContent;
    if (viewport.getAttribute('content') !== content) viewport.setAttribute('content', content);
    document.documentElement.classList.toggle(portraitCanvasClass, useFixedCanvas);
  };

  updateViewport();
  window.addEventListener('orientationchange', updateViewport);
  window.addEventListener('resize', updateViewport);
  screen.orientation?.addEventListener?.('change', updateViewport);
  coarsePointer.addEventListener?.('change', updateViewport);
  coarsePointer.addListener?.(updateViewport);
})();
