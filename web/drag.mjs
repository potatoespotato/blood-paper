/** Calls `start(event)` when a drag begins; the function it returns gets the distance moved, in pixels of the picture. None returned: no drag. */
export function drag(target, start, scale, done) {
  target.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const move = start(event);
    if (!move) return;
    event.stopPropagation();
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

/** Lets the margins of a box, where nothing else lies, be pulled up and down; `scroll` gets the pixels to scroll by. */
export function pullMargins(box, scroll) {
  drag(box, ({ target, clientX }) => {
    if (target !== box) return null;
    // A press on the scrollbar comes from the box too.
    if (box.scrollHeight > box.clientHeight && clientX >= box.getBoundingClientRect().left + box.clientWidth) return null;
    let last = 0;
    // By steps: the text may be laid out anew or replaced during the drag.
    return (_, dy) => { scroll(last - dy); last = dy; };
  }, () => 1);
}
