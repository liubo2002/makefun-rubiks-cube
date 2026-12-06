# Rubik's Cube Solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![Rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/liubo2002/makefun-rubiks-cube/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![Reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/liubo2002/makefun-rubiks-cube/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A single-file, deterministic Node 22 TypeScript Rubik's Cube solver using Kociemba's two-phase algorithm with `D4h` symmetry-reduced `flipSlice × twist` Phase-1 pruning (exact through depth 8 via dual bitsets and an L2-resident hash table), `cp × sp` and `udep × sp` Phase-2 pruning, 6-orientation search (all 3 axes, forward and inverse), and `F2`-paired `P1 · P2 · T` suffix pre-move search bounded by a fixed deterministic work budget.

Built with [make.fun](https://make.fun/r/3dypg9cb)
