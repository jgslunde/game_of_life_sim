"use strict";

const $ = (id) => document.getElementById(id);

const canvas = $("grid");
const life = new Life();
const view = new View(canvas);

let start = null; // the pattern at generation 0, saved when it is first stepped
let running = false;

// Generations per second at each position of the slider.
const SPEEDS = [1 / 4, 1 / 2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60];
let speed = 2;

let tool = "draw"; // draw, erase, pan or place
let toolBeforePlacing = "draw";
let pattern = null; // rows of the pattern being placed
let pointer = null; // last known position over the canvas, for the outline


// Drawing and the run loop

let frameRequested = false;
let lastFrame = 0;
let owed = 0; // generations due but not computed yet

function redraw() {
  if (frameRequested) return;
  frameRequested = true;
  requestAnimationFrame(frame);
}

function frame(now) {
  frameRequested = false;
  if (running) {
    if (!holdForSecondFinger(now)) advance(now);
    lastFrame = now;
  }

  view.draw(life, ghost());
  $("generation").textContent = life.generation;
  $("population").textContent = life.population;

  if (running) redraw();
}

function advance(now) {
  owed += Math.min(now - lastFrame, 100) * speed / 1000;
  const began = performance.now();
  while (owed >= 1 && performance.now() - began < 12) {
    step();
    owed--;
  }
  // Too slow to keep up: forget the backlog rather than lock up the page.
  if (owed >= 1) owed %= 1;
}

function step() {
  if (life.generation === 0) start = life.snapshot();
  life.step();
}

function setRunning(value) {
  if (value && !running) {
    lastFrame = performance.now();
    owed = 1; // show the first generation straight away
  }
  running = value;
  $("play").textContent = running ? "Pause" : "Play";
  redraw();
}


// Commands

function stepOnce() {
  setRunning(false);
  step();
}

function restart() {
  setRunning(false);
  if (life.generation > 0) life.restore(start);
}

function clear() {
  setRunning(false);
  life.clear();
}

// Reads a number field, putting it back in range if it isn't.
function read(input) {
  const typed = Math.round(input.valueAsNumber);
  const value = Number.isNaN(typed)
    ? Number(input.defaultValue)
    : clamp(typed, Number(input.min), Number(input.max));
  input.value = value;
  return value;
}

function randomize() {
  const w = read($("fill-width"));
  const h = read($("fill-height"));
  const density = read($("fill-density")) / 100;
  const area = { x: Math.round(view.x - w / 2), y: Math.round(view.y - h / 2), w, h };
  life.randomize(area.x, area.y, w, h, density);
  view.reveal(area);
  redraw();
}

// Sets the fill size to what the screen holds, so the first fill covers it.
function fillScreen() {
  const { w, h } = view.startingArea();
  $("fill-width").value = $("fill-width").defaultValue = w;
  $("fill-height").value = $("fill-height").defaultValue = h;
  const area = { x: 0, y: 0, w: read($("fill-width")), h: read($("fill-height")) };
  view.showArea(area, Math.floor(view.largestSize(w, h)));
  randomize();
}

function fit() {
  const area = life.bounds();
  if (area) view.fit(area);
  redraw();
}

function zoomStep(direction) {
  view.zoomStep(direction);
  redraw();
}

function setTool(name) {
  tool = name;
  if (tool !== "place") {
    pattern = null;
    $("pattern").value = "";
  }
  for (const button of document.querySelectorAll("[data-tool]")) {
    if (button !== canvas) button.setAttribute("aria-pressed", button.dataset.tool === tool);
  }
  $("pattern").classList.toggle("active", tool === "place");
  $("turn").hidden = tool !== "place";
  canvas.dataset.tool = tool;
  redraw();
}

function pickPattern(name) {
  if (!name) return stopPlacing();
  if (tool !== "place") toolBeforePlacing = tool;
  pattern = PATTERNS[name];
  setTool("place");
}

function stopPlacing() {
  if (tool === "place") setTool(toolBeforePlacing);
}

function turnPattern() {
  if (pattern) pattern = turn(pattern);
  redraw();
}

function ghost() {
  if (!pattern || !pointer) return null;
  const cell = view.cellAt(pointer.x, pointer.y);
  return {
    rows: pattern,
    x: cell.x - Math.floor(pattern[0].length / 2),
    y: cell.y - Math.floor(pattern.length / 2),
  };
}


// Mouse and touch

const pointers = new Map(); // every button or finger that is down
let drag = null; // what they are doing

function position(event) {
  const box = canvas.getBoundingClientRect();
  return {
    x: event.clientX - box.left - canvas.clientLeft,
    y: event.clientY - box.top - canvas.clientTop,
  };
}

function beginStroke(at, isTouch) {
  drag = {
    type: "stroke",
    alive: tool === "draw",
    cell: view.cellAt(at.x, at.y),
    changed: new Map(),
    touchedAt: isTouch ? performance.now() : null,
  };
  paint(drag.cell.x, drag.cell.y);
}

function paint(x, y) {
  const key = `${x},${y}`;
  if (!drag.changed.has(key)) drag.changed.set(key, { x, y, alive: life.get(x, y) });
  life.set(x, y, drag.alive);
}

// Paints a line from the last cell to this one, since a fast pointer skips cells.
function continueStroke(at) {
  const from = drag.cell;
  const to = view.cellAt(at.x, at.y);
  // Far zoomed out, a short stroke can span millions of cells. Don't paint them all.
  const steps = Math.min(20000, Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)));
  for (let i = 1; i <= steps; i++) {
    paint(
      Math.round(from.x + (to.x - from.x) * i / steps),
      Math.round(from.y + (to.y - from.y) * i / steps)
    );
  }
  drag.cell = to;
}

function undoStroke() {
  for (const { x, y, alive } of drag.changed.values()) life.set(x, y, alive);
}

// The first finger of a pinch looks just like the start of a stroke. Waiting a
// moment before the next generation means the stroke can still be undone.
function holdForSecondFinger(now) {
  return drag?.type === "stroke" && drag.touchedAt !== null && now - drag.touchedAt < 150;
}

function spread() {
  const [a, b] = pointers.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button > 1) return;
  if (event.button === 1) event.preventDefault(); // no autoscroll
  document.activeElement?.blur();

  const at = position(event);
  const isTouch = event.pointerType === "touch";
  canvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, at);

  if (pointers.size === 2) {
    if (drag?.type === "stroke") undoStroke();
    pointer = null;
    drag = { type: "pinch", last: spread() };
  } else if (pointers.size === 1) {
    pointer = at;
    if (event.button === 1 || tool === "pan") {
      drag = { type: "pan" };
      canvas.classList.add("panning");
    } else if (tool === "place") {
      drag = { type: "place" };
    } else {
      beginStroke(at, isTouch);
    }
  }
  redraw();
});

canvas.addEventListener("pointermove", (event) => {
  // Otherwise the pattern menu keeps the keyboard, and T does nothing.
  if (document.activeElement === $("pattern")) $("pattern").blur();

  const at = position(event);
  const before = pointers.get(event.pointerId);
  if (before) pointers.set(event.pointerId, at);
  if (!before || (drag && drag.type !== "pinch")) pointer = at;

  if (before && drag?.type === "stroke") {
    continueStroke(at);
  } else if (before && drag?.type === "pan") {
    view.panBy(at.x - before.x, at.y - before.y);
  } else if (before && drag?.type === "pinch" && pointers.size === 2) {
    const now = spread();
    view.panBy(now.x - drag.last.x, now.y - drag.last.y);
    view.zoomTo(view.zoom * now.distance / drag.last.distance, now.x, now.y);
    drag.last = now;
  } else if (!pattern) {
    return;
  }
  redraw();
});

function release(event) {
  if (!pointers.delete(event.pointerId)) return;
  const placing = drag?.type === "place" && event.type === "pointerup" && ghost();
  if (placing) life.stamp(placing.rows, placing.x, placing.y);

  // After a pinch, the finger that is still down does nothing until lifted.
  drag = null;
  canvas.classList.remove("panning");
  if (event.pointerType === "touch") pointer = null;
  redraw();
}

canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);

canvas.addEventListener("pointerleave", () => {
  if (pointers.size === 0) pointer = null;
  redraw();
});

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const at = position(event);
  const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE;
  const delta = event.deltaY * (lines ? 33 : 1);
  // Browsers report a trackpad pinch as a wheel with Ctrl held and small steps.
  const rate = event.ctrlKey ? 0.01 : 0.002;
  view.zoomTo(view.zoom * Math.exp(-clamp(delta, -150, 150) * rate), at.x, at.y);
  redraw();
}, { passive: false });


// Buttons and fields

const buttons = {
  "play": () => setRunning(!running),
  "step": stepOnce,
  "restart": restart,
  "clear": clear,
  "turn": turnPattern,
  "zoom-in": () => zoomStep(1),
  "zoom-out": () => zoomStep(-1),
  "fit": fit,
};

for (const [id, action] of Object.entries(buttons)) {
  $(id).addEventListener("click", action);
}

for (const button of document.querySelectorAll("button")) {
  if (button.dataset.tool) {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  }
  // Clicking must not focus the button, or Space would press it again.
  button.addEventListener("mousedown", (event) => {
    event.preventDefault();
    document.activeElement?.blur();
  });
}

for (const name of Object.keys(PATTERNS)) $("pattern").add(new Option(name));
$("pattern").addEventListener("change", (event) => pickPattern(event.target.value));

$("fill").addEventListener("submit", (event) => {
  event.preventDefault();
  randomize();
});
$("fill").addEventListener("change", (event) => read(event.target));

function readSpeed() {
  speed = SPEEDS[$("speed").valueAsNumber];
  const label = `${speed < 1 ? `1/${1 / speed}` : speed} per second`;
  $("speed-value").textContent = label;
  $("speed").setAttribute("aria-valuetext", label);
}
$("speed").addEventListener("input", readSpeed);


// Keyboard

function moveView(dx, dy) {
  view.panBy(-dx * 60, -dy * 60);
  redraw();
}

const keys = {
  " ": () => setRunning(!running),
  "r": restart,
  "c": clear,
  "n": randomize,
  "d": () => setTool("draw"),
  "e": () => setTool("erase"),
  "p": () => setTool("pan"),
  "f": fit,
  "t": turnPattern,
  "escape": stopPlacing,
};

const repeatingKeys = {
  "s": stepOnce,
  "+": () => zoomStep(1),
  "=": () => zoomStep(1),
  "-": () => zoomStep(-1),
  "arrowleft": () => moveView(-1, 0),
  "arrowright": () => moveView(1, 0),
  "arrowup": () => moveView(0, -1),
  "arrowdown": () => moveView(0, 1),
};

// True if the focused control needs this key for itself.
function isTaken(key, target) {
  if (target.matches("input[type=number], select")) return key !== "escape";
  if (target.matches("input[type=range]")) return key.startsWith("arrow");
  if (target.matches("button")) return key === " ";
  return false;
}

document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (isTaken(key, event.target)) return;

  const action = repeatingKeys[key] || (!event.repeat && keys[key]);
  if (action) action();
  if (action || key === " ") event.preventDefault();
});


// Start

new ResizeObserver(() => {
  view.resize();
  redraw();
}).observe(canvas);

readSpeed(); // browsers may restore the slider after a reload
setTool("draw");
fillScreen();
