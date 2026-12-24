/** Calls `start()` when a drag begins; the function it returns gets the distance moved, in pixels of the picture. */
export function drag(target, start, scale, done) {
  target.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const move = start();
    target.setPointerCapture(event.pointerId);
    target.classList.add('held');
    const step = (now) => move((now.clientX - event.clientX) / scale(), (now.clientY - event.clientY) / scale());
    const end = () => {
      target.classList.remove('held');
      target.removeEventListener('pointermove', step);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      done?.();
    };
    target.addEventListener('pointermove', step);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  });
}
