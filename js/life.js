"use strict";

// The grid has no size. Only live cells are stored, in a Set, with each cell's
// coordinates packed into one number:
//
//   key = (x + HALF) * SPAN + (y + HALF)
//
// Keys stay below 2^52, so they are exact, and stepping to a neighbour is just
// adding a constant.

const HALF = 2 ** 25;
const SPAN = 2 ** 26;

// The outermost row and column on each side are never alive. That way a
// neighbour's key can't wrap around to the opposite edge.
const LIMIT = HALF - 2;

const NEIGHBOURS = [
  -SPAN - 1, -SPAN, -SPAN + 1,
  -1, 1,
  SPAN - 1, SPAN, SPAN + 1,
];

const keyOf = (x, y) => (x + HALF) * SPAN + (y + HALF);
const xOf = (key) => Math.floor(key / SPAN) - HALF;
const yOf = (key) => (key % SPAN) - HALF;
const inRange = (x, y) => Math.abs(x) <= LIMIT && Math.abs(y) <= LIMIT;

class Life {
  constructor() {
    this.cells = new Set();
    this.generation = 0;
  }

  get population() {
    return this.cells.size;
  }

  get(x, y) {
    return inRange(x, y) && this.cells.has(keyOf(x, y));
  }

  set(x, y, alive) {
    if (!inRange(x, y)) return;
    if (alive) this.cells.add(keyOf(x, y));
    else this.cells.delete(keyOf(x, y));
  }

  step() {
    const counts = new Map();
    for (const key of this.cells) {
      for (const offset of NEIGHBOURS) {
        const neighbour = key + offset;
        counts.set(neighbour, (counts.get(neighbour) || 0) + 1);
      }
    }

    const next = new Set();
    for (const [key, count] of counts) {
      if (count === 3 || (count === 2 && this.cells.has(key))) {
        if (inRange(xOf(key), yOf(key))) next.add(key);
      }
    }

    this.cells = next;
    this.generation++;
  }

  clear() {
    this.cells = new Set();
    this.generation = 0;
  }

  // Replaces everything with a w by h random block whose top left cell is x, y.
  randomize(x, y, w, h, density, random = Math.random) {
    this.clear();
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < h; j++) {
        if (random() < density) this.set(x + i, y + j, true);
      }
    }
  }

  stamp(rows, x, y) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === "O") this.set(x + i, y + j, true);
      }
    });
  }

  forEach(visit) {
    for (const key of this.cells) visit(xOf(key), yOf(key));
  }

  bounds() {
    if (this.cells.size === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.forEach((x, y) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    });
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  snapshot() {
    return { cells: new Set(this.cells), generation: this.generation };
  }

  restore(snapshot) {
    this.cells = new Set(snapshot.cells);
    this.generation = snapshot.generation;
  }
}

if (typeof module !== "undefined") module.exports = { Life, LIMIT };
