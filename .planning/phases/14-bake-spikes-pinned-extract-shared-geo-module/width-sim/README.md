# Width solidity lock (GEO-04) — recorded 2026-12-06 from pin 2026-12-06T095124Z__pbf

Method: tools/simulate-width-solidity.js paints the generate-minimap landuse recipe (base [1,255,0], water [1,0,0], curb [70,255,220] at width/2+5 m, edge [132,255,128] at width/2, asphalt [158,255,128] at width/2-1.2 m, bridges last) on a 2048x2048 canvas over a 2400 m square, downsamples 2048 -> 1024 by 2x2 box average, applies one separable [1,2,1]/4 blur pass (blur leg ON), then samples centrelines every 2 m: solid iff R >= 131 or G >= 127.5 (boe decode). Synthetic leg: shoreline half-plane with a perpendicular crossing and a parallel road 10 m landward. Real leg: pinned water carved, drivable centrelines painted per class (parking_aisle excluded when the discriminator is present; 0 excluded in this pin).

Lock rule (14-LOCKS.md, single lower bound): smallest candidate width at or above max(startWidth - 4 m, STACK floor) with at least 99 percent solid samples on both legs, blur on; never above the ARCH cap; unreachable 99 locks the cap with a residual gap. STACK floors: motorway 18, trunk 16, primary 14, secondary 11, tertiary 9, minor 8, service 4.

PPJ reserve widths (32/22/16 m) were rejected per CONTEXT and are never used; widths are per carriageway way.

| class | start | floor | cap | candidates | locked width (m) | type | synthetic % @ locked | real % @ locked |
|---|---:|---:|---:|---|---:|---|---:|---:|
| motorway | 24 | 18 | 24 | 20, 21, 22, 23, 24 | 20 | boulevard | 100 | 100 |
| trunk | 20 | 16 | 20 | 16, 17, 18, 19, 20 | 16 | boulevard | 100 | 100 |
| primary | 16 | 14 | 16 | 14, 15, 16 | 14 | avenue | 100 | 100 |
| secondary | 13 | 11 | 13 | 11, 12, 13 | 11 | avenue | 100 | 100 |
| tertiary | 11 | 9 | 11 | 9, 10, 11 | 9 | street | 100 | 100 |
| minor | 8 | 8 | 8 | 8 | 8 | street | 100 | 100 |
| service | 6 | 4 | 6 | 4, 5, 6 | 4 | street | 100 | 100 |

Note: the pinned extract contains no drivable trunk centrelines, so the real leg for trunk sampled 0 points; its real solidPct is recorded vacuous 100 and the synthetic leg governs its lock (see widths.json lockRule).

Machine record: widths.json in this directory (recordedAt, recordedFromPin, per-class candidatesTried, solidPctByWidth, lockedWidth, lockedType, lockRule). toolkit/lib/geo/widths.js transcribes the locked values; tools/check-geo-module.js asserts equality.
