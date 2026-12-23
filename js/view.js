"use strict";

const PAPER = "#ebe9e1";
const INK = "#1d1c1a";
const RULE = "#d9d6cc";
const RULE_TENTH = "#c4c0b2";
const RED = "#b3261e";

const MIN_SCALE = 1 / 16; // Fit may go further out than this
const MAX_SCALE = 64;
const START_SCALE = 16;
const GRID_FROM = 6; // no grid lines below this many px per cell

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    // The grid point in the middle of the canvas.
    this.x = 0;
    this.y = 0;
    this.zoom = START_SCALE;
    this.resize();
  }

  resize() {
    const ratio = window.devicePixelRatio || 1;
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.round(this.width * ratio));
    this.canvas.height = Math.max(1, Math.round(this.height * ratio));
    if (ratio !== this.ratio) {
      this.ratio = ratio;
      this.setZoom(this.zoom);
    }
  }

  // Sizes are in screen pixels per cell. They are whole numbers, so that all
  // cells look the same, or 1/2, 1/3 and so on when zoomed out past one pixel.
  // Only showArea stretches them slightly, to fit whole cells on the screen.
  setZoom(zoom) {
    // Fit can end up beyond the usual minimum. Don't jump back in from there.
    this.zoom = clamp(zoom, Math.min(MIN_SCALE, this.zoom), MAX_SCALE);
    const pixels = this.zoom * this.ratio;
    this.size = pixels >= 1 ? Math.round(pixels) : 1 / Math.round(1 / pixels);
    this.sizeX = this.size;
    this.sizeY = this.size;
    this.baseX = 0;
    this.baseY = 0;
  }

  // The left edge of column x and the top edge of row y, in screen pixels.
  // Offsets are rounded separately from the position of the grid, so cells
  // don't change size while panning.
  columnEdge(x) {
    const offset = Math.round(this.canvas.width / 2 - (this.x - this.baseX) * this.sizeX);
    return offset + Math.floor((x - this.baseX) * this.sizeX + 1e-6);
  }

  rowEdge(y) {
    const offset = Math.round(this.canvas.height / 2 - (this.y - this.baseY) * this.sizeY);
    return offset + Math.floor((y - this.baseY) * this.sizeY + 1e-6);
  }

  // The cell under a point given in CSS pixels from the canvas corner.
  cellAt(px, py) {
    const sx = px * this.ratio;
    const sy = py * this.ratio;
    let x = Math.floor(this.x + (sx - this.canvas.width / 2) / this.sizeX);
    let y = Math.floor(this.y + (sy - this.canvas.height / 2) / this.sizeY);
    // Edges are rounded to pixels, so this can be one cell off.
    if (this.columnEdge(x) > sx) x--;
    else if (this.columnEdge(x + 1) <= sx) x++;
    if (this.rowEdge(y) > sy) y--;
    else if (this.rowEdge(y + 1) <= sy) y++;
    return { x, y };
  }

  moveTo(x, y) {
    this.x = clamp(x, -LIMIT, LIMIT);
    this.y = clamp(y, -LIMIT, LIMIT);
  }

  panBy(dx, dy) {
    this.moveTo(
      this.x - dx * this.ratio / this.sizeX,
      this.y - dy * this.ratio / this.sizeY
    );
  }

  // Changes the zoom while keeping whatever is at px, py in place.
  zoomTo(zoom, px = this.width / 2, py = this.height / 2) {
    const dx = (px - this.width / 2) * this.ratio;
    const dy = (py - this.height / 2) * this.ratio;
    const x = this.x + dx / this.sizeX;
    const y = this.y + dy / this.sizeY;
    this.setZoom(zoom);
    this.moveTo(x - dx / this.sizeX, y - dy / this.sizeY);
  }

  // One notch in or out. Always moves on to a different size.
  zoomStep(direction) {
    const larger = (n) => Math.max(n + 1, Math.round(n * 1.25));
    const smaller = (n) => Math.min(n - 1, Math.round(n / 1.25));
    let size = this.size;
    if (direction > 0) size = size >= 1 ? larger(size) : 1 / Math.max(1, smaller(1 / size));
    else size = size > 1 ? smaller(size) : 1 / larger(1 / size);
    this.zoomTo(size / this.ratio);
  }

  // Of the sizes in a range, the one that leaves the least of a cell over at
  // the edges of the canvas. Prefers larger sizes.
  neatestSize(from, to) {
    const { width, height } = this.canvas;
    let best = Math.floor(to);
    const waste = (size) => width % size + height % size;
    for (let size = best - 1; size >= from; size--) {
      if (waste(size) < waste(best)) best = size;
    }
    return best;
  }

  // How many whole cells the canvas holds at roughly the starting zoom.
  startingArea() {
    const size = this.neatestSize(14 * this.ratio, 18 * this.ratio);
    return {
      w: Math.max(1, Math.floor(this.canvas.width / size)),
      h: Math.max(1, Math.floor(this.canvas.height / size)),
    };
  }

  // The largest size at which a w by h area fits.
  largestSize(w, h) {
    return Math.min(
      this.canvas.width / w,
      this.canvas.height / h,
      MAX_SCALE * this.ratio
    );
  }

  // Centres an area at the given size, with a whole number of columns and rows
  // on screen. The few pixels left over are shared out between the cells.
  showArea(area, size) {
    const columns = Math.max(1, Math.floor(this.canvas.width / size + 1e-6));
    const rows = Math.max(1, Math.floor(this.canvas.height / size + 1e-6));
    this.zoom = size / this.ratio;
    this.size = size;
    this.sizeX = this.canvas.width / columns;
    this.sizeY = this.canvas.height / rows;
    this.baseX = area.x - Math.floor((columns - area.w) / 2);
    this.baseY = area.y - Math.floor((rows - area.h) / 2);
    this.moveTo(this.baseX + columns / 2, this.baseY + rows / 2);
  }

  // Shows all of an area with a little room around it.
  fit(area) {
    const tight = this.largestSize(area.w + 2, area.h + 2);
    const margin = Math.max(1, Math.ceil(8 * this.ratio / tight));
    const size = this.largestSize(area.w + 2 * margin, area.h + 2 * margin);
    this.showArea(area, size >= 1 ? this.neatestSize(size * 0.85, size) : size);
  }

  // Leaves the view alone if the area is on screen, and otherwise moves and
  // zooms out just enough to show it.
  reveal(area) {
    const visible =
      this.columnEdge(area.x) >= 0 &&
      this.rowEdge(area.y) >= 0 &&
      this.columnEdge(area.x + area.w) <= this.canvas.width &&
      this.rowEdge(area.y + area.h) <= this.canvas.height;
    if (visible) return;
    const size = Math.min(this.size, this.largestSize(area.w, area.h));
    this.showArea(area, size >= 1 ? Math.floor(size) : size);
  }

  draw(life, ghost) {
    const { context, canvas } = this;
    const showGrid = this.size / this.ratio >= GRID_FROM;
    const line = showGrid ? Math.max(1, Math.round(this.ratio / 2)) : 0;

    context.fillStyle = PAPER;
    context.fillRect(0, 0, canvas.width, canvas.height);

    const first = this.cellAt(0, 0);
    const last = this.cellAt(this.width, this.height);
    if (showGrid) this.drawGrid(first, last, line);

    context.fillStyle = INK;
    life.forEach((x, y) => {
      if (x < first.x || x > last.x || y < first.y || y > last.y) return;
      const left = this.columnEdge(x);
      const top = this.rowEdge(y);
      context.fillRect(
        left + line,
        top + line,
        Math.max(1, this.columnEdge(x + 1) - left - line),
        Math.max(1, this.rowEdge(y + 1) - top - line)
      );
    });

    if (ghost) this.drawGhost(ghost, line);
  }

  drawGrid(first, last, line) {
    const { context, canvas } = this;

    // Two passes, so the darker lines are never crossed by lighter ones.
    for (const tenth of [false, true]) {
      context.fillStyle = tenth ? RULE_TENTH : RULE;
      for (let x = first.x; x <= last.x; x++) {
        if ((x % 10 === 0) === tenth) {
          context.fillRect(this.columnEdge(x), 0, line, canvas.height);
        }
      }
      for (let y = first.y; y <= last.y; y++) {
        if ((y % 10 === 0) === tenth) {
          context.fillRect(0, this.rowEdge(y), canvas.width, line);
        }
      }
    }
  }

  // The outline of a pattern that is about to be placed.
  drawGhost({ rows, x, y }, line) {
    const { context } = this;
    const filled = (i, j) => rows[j]?.[i] === "O";
    const pen = Math.max(1, Math.min(this.size, Math.round(1.5 * this.ratio)));

    context.fillStyle = RED;
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (!filled(i, j)) continue;
        const left = this.columnEdge(x + i);
        const top = this.rowEdge(y + j);
        const w = Math.max(1, this.columnEdge(x + i + 1) - left + line);
        const h = Math.max(1, this.rowEdge(y + j + 1) - top + line);
        if (!filled(i, j - 1)) context.fillRect(left, top, w, pen);
        if (!filled(i, j + 1)) context.fillRect(left, top + h - pen, w, pen);
        if (!filled(i - 1, j)) context.fillRect(left, top, pen, h);
        if (!filled(i + 1, j)) context.fillRect(left + w - pen, top, pen, h);
      }
    });
  }
}
