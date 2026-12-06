# rubiks-cube-solver

An original two-phase (Kociemba-style) Rubik's cube solver in plain
JavaScript (`main.ts` + `solver.mjs`, Node 22, nothing installed), written
for the make.fun gauntlet. It answers 10 scrambled cubes with move strings
in the half-turn metric, as short as it can find them.

How it works:

- The cubie model and the 18 face turns are derived from 3D geometry in
  `solver.mjs` (facelet strings in Kociemba order U, R, F, D, L, B); no
  third-party solver code is used.
- Phase 1 drives the cube into the subgroup `<U, D, R2, F2, L2, B2>`
  (orientations solved, slice edges in the slice); phase 2 finishes inside
  the subgroup. Coordinates are twist/flip/slice for phase 1 and corner,
  UD-edge and slice-edge permutations for phase 2, with exact
  breadth-first pruning tables for coordinate pairs — (twist, slice),
  (flip, slice), (twist, flip), (corner, slice-perm), (UD-edge,
  slice-perm) — all generated at startup in about a second.
- Instead of stopping at the first solution, phase-1 solutions are
  enumerated at increasing depth, deduplicated by their phase-2 state,
  sorted by the phase-2 lower bound, and phase 2 is attempted breadth
  first by target total length across all candidates, each attempt
  node-capped so one hard proof cannot eat the budget.
- The search budget is a fixed node count shared across six views of
  each cube (one whole-cube rotation per axis, so phase 1 orients each
  of the three axes, each view also inverted), searched in ascending
  phase-1 distance order, and across the whole set — never a clock, so
  two runs write identical bytes. Phase-1 enumeration goes six levels
  past the phase-1 lower bound, and the last two phase-1 levels iterate
  precomputed zeroing / near-zeroing move lists instead of all moves.

On the kit practice set it solves all 10 cubes in 188 moves total (mean
18.8) for a practice score of 716,323, in about 35 seconds locally; on
60 self-generated 16–18-move scrambles (two seeds of 30) it totals 1,077
moves, averaging 17.95.

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/impaczynw04312-rgb/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/impaczynw04312-rgb/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

Bounty: [Build the best Rubik's Cube solver, 6 December 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
