// Browsers cap how tall an element can be, so past MAX the real height is squeezed.
// Small scrolls stay exact; a jump of more than a screen maps proportionally.
export const MAX = 8_000_000;

export class Geometry {
  constructor(rows, rowHeight, viewHeight, max = MAX) {
    this.rows = rows;
    this.rowHeight = rowHeight;
    this.max = max;
    this.offset = 0;
    this.previous = 0;
    this.resize(viewHeight);
  }

  resize(viewHeight) {
    this.view = viewHeight;
    this.total = Math.max(this.rows * this.rowHeight, viewHeight);
    this.height = Math.min(this.total, this.max);
    this.step = this.height / 100;
    this.steps = this.height < this.total ? Math.floor(this.total / this.step) : 1;
    this.squeeze = this.steps > 1 ? (this.total - this.height) / (this.steps - 1) : 0;
  }

  /** Moves to a position in the full list; returns the scrollTop that shows it. */
  moveTo(top) {
    const y = Math.max(0, Math.min(top, this.total - this.view));
    this.offset = Math.round(Math.min(this.steps - 1, Math.floor(y / this.step)) * this.squeeze);
    this.previous = y - this.offset;
    return this.previous;
  }

  /** Takes the scrollTop the browser reports; returns the one it should have. */
  scrolled(scrollTop) {
    const distance = Math.abs(scrollTop - this.previous);
    if (this.squeeze === 0) { this.previous = scrollTop; return scrollTop; }
    if (distance < this.view) return this.moveTo(scrollTop + this.offset);
    const y = scrollTop * ((this.total - this.view) / (this.height - this.view));
    this.offset = Math.round(Math.min(this.steps - 1, Math.floor(y / this.step)) * this.squeeze);
    this.previous = scrollTop;
    return scrollTop;
  }

  get top() { return this.previous + this.offset; }

  /** The rows to draw, `extra` beyond each edge. */
  range(extra) {
    const first = Math.max(0, Math.floor(this.top / this.rowHeight) - extra);
    const last = Math.min(this.rows, Math.ceil((this.top + this.view) / this.rowHeight) + extra);
    return [first, last];
  }
}
