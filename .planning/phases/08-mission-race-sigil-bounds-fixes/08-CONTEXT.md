# Phase 8: Mission, Race & Sigil Bounds Fixes — Context

**Phase:** 08-mission-race-sigil-bounds-fixes
**Milestone:** v1.1
**Requirements:** FIX-01, FIX-02, FIX-03, FIX-04

## Goal
Ensure all 17 story missions, 23 checkpoint races, and 54 sigil tokens have valid, reachable positions inside Ampang's map bounds (`[-1200, 1200] x [-1000, 1000]`) when playing in Ampang, snapped to navigable road segments.

## Analysis Summary
- Metro bounds: `[-1888, 1888] x [-1692, 1692]`.
- Ampang bounds: `[-1200, 1200] x [-1000, 1000]`.
- Out-of-bounds items in Ampang:
  - 11 mission checkpoints across 7 missions (`sideways-sermon`, `dead-mans-pedal`, `runway-rocket`, `diplomatic-plates`, `dockside-tornado`, `clean-sheet`, `overdrive`).
  - 16 collectible sigil tokens.
  - Race gates crossing beyond border limits.
- Repositioning snaps coordinates to the nearest point on Ampang's 189 road segments.
