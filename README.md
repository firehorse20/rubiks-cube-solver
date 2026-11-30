# Rubik's Cube Solver — near-optimal two-phase + fixed node budget

[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/firehorse20/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/firehorse20/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

Entry for [make.fun — Build the best Rubik's Cube solver, 29 November 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129).

## What it does

`main.ts` (Node 22, stdlib only, no network) reads each `/input/<id>/cube.txt`
(a 54-letter Kociemba facelet string), solves the cube, and writes
`/output/<id>/solution.txt` — a move string in the half-turn metric.

It is Herbert Kociemba's two-phase algorithm, implemented from scratch:

- **Phase 1** drives the cube into the subgroup `<U, D, R2, F2, L2, B2>` using
  twist (3⁷), flip (2¹¹) and slice-position (C(12,4)) coordinates, pruned by
  the slice×twist and slice×flip tables.
- **Phase 2** solves inside the subgroup using corner permutation (8!),
  UD-edge permutation (8!) and slice-edge permutation (4!), pruned by the
  corner×slice and edge×slice tables.
- All tables are built at run time by BFS from the solved state; nothing is
  read from anywhere but the repository.

## Why it beats the house baseline

The house baseline (two-phase 1.0.0, cubejs) stops at its **first** solution
of at most 22 moves. This solver keeps searching for shorter solutions until
a **fixed node budget** (50,000,000 search nodes per cube) is spent, then
keeps the shortest it found. On the kit's practice set it averages **19.3
moves** against the baseline's 21.8.

Practice set (kit scorer, `program/scorer/score.ts`):

| cube | moves | par | points |
|------|-------|-----|--------|
| i001 | 16 | 14 | 812 |
| i002 | 20 | 15 | 650 |
| i003 | 19 | 14 | 634 |
| i004 | 20 | 14 | 592 |
| i005 | 19 | 16 | 767 |
| i006 | 20 | 14 | 592 |
| i007 | 20 | 14 | 592 |
| i008 | 19 | 15 | 698 |
| i009 | 20 | 16 | 712 |
| i010 | 20 | 15 | 650 |

**Score 670,078** (baseline: 564,967), all 10 instances answered, mean 19.3 moves.

## Determinism

The search counts nodes, never the clock: no `Date.now()`, no
`performance.now()`, no randomness, no environment reads. Two runs on the
practice set write byte-identical outputs. Wall time is ~28–34 s for the
whole set of 10 on one CPU, inside the 60 s budget. The first solution of at
most 22 moves needs at most ~1.2M nodes on the practice set, so the
first-solution fallback in the driver never fires at this budget.

## Local run

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=path/to/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```
