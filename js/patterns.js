"use strict";

const PATTERNS = {
  "Glider": [
    ".O.",
    "..O",
    "OOO",
  ],
  "Lightweight spaceship": [
    ".O..O",
    "O....",
    "O...O",
    "OOOO.",
  ],
  "Pulsar": [
    "..OOO...OOO..",
    ".............",
    "O....O.O....O",
    "O....O.O....O",
    "O....O.O....O",
    "..OOO...OOO..",
    ".............",
    "..OOO...OOO..",
    "O....O.O....O",
    "O....O.O....O",
    "O....O.O....O",
    ".............",
    "..OOO...OOO..",
  ],
  "R-pentomino": [
    ".OO",
    "OO.",
    ".O.",
  ],
  "Acorn": [
    ".O.....",
    "...O...",
    "OO..OOO",
  ],
  "Gosper glider gun": [
    "........................O...........",
    "......................O.O...........",
    "............OO......OO............OO",
    "...........O...O....OO............OO",
    "OO........O.....O...OO..............",
    "OO........O...O.OO....O.O...........",
    "..........O.....O.......O...........",
    "...........O...O....................",
    "............OO......................",
  ],
};

// A quarter turn clockwise.
function turn(rows) {
  return Array.from(rows[0], (_, i) =>
    rows.map((row) => row[i]).reverse().join("")
  );
}

if (typeof module !== "undefined") module.exports = { PATTERNS, turn };
