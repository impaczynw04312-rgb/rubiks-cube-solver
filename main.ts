// Entry point for the make.fun rubiks-cube-solver bounty: read every
// /input/<id>/cube.txt, write a solving move string to
// /output/<id>/solution.txt. The solver (solver.mjs) is an original
// two-phase implementation; see README.md.
//
// One fixed node budget is shared across the whole set (never a clock, so
// two runs write identical bytes): each cube gets an equal share of what
// remains, so budget an easy cube does not spend carries to the next.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { initTables, moveName, parseFacelets, solve } from './solver.mjs';

const TOTAL_NODE_BUDGET = 45000000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
initTables();
const ids = readdirSync(I).sort();
let remaining = TOTAL_NODE_BUDGET;
ids.forEach((id, i) => {
  const cube = parseFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const budget = Math.max(1, Math.floor(remaining / (ids.length - i)));
  const { moves, nodes } = solve(cube, budget);
  remaining -= nodes;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
});
