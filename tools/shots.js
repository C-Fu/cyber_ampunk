// Pose catalogue (Phase 13, VER-03/VER-04): the single list landmark and
// motion captures both read. Static data only — no page logic lives here.
// Default-entry bearings are the values capture-landmarks' own hull-free
// search returns (recomputed and compared by --check-shots).
//
// LED_PERIOD_S is the MEASURED engine breath period for the Saloma instance
// (4.0 s, R² 0.98 — see tools/probe-led-breath.js). It supersedes the 6.73 s
// research estimate, whose omega formula the live series falsified.

const LED_PERIOD_S = 4.0;
const MOTION_DT_S = 2.0;
const SPEC_DT_S = 2.5;

const LANDMARKS = [
  { id: 'klcc-1', kind: 'landmark', name: 'twr_klcc_1', bearing: 0, label: 'KLCC Tower 1' },
  { id: 'klcc-2', kind: 'landmark', name: 'twr_klcc_2', bearing: 0, label: 'KLCC Tower 2' },
  { id: 'kl-tower', kind: 'landmark', name: 'twr_kl_tower', bearing: 0, framing: 'north-elevated', label: 'KL Tower' },
  { id: 'saloma', kind: 'landmark', name: 'twr_saloma_link', bearing: 0, label: 'Saloma Link' },
  { id: 'ampang-point', kind: 'landmark', name: 'twr_ampang_point', bearing: 0, label: 'Ampang Point' },
  { id: 'lrt-cempaka', kind: 'landmark', name: 'twr_lrt_cempaka', bearing: 0, label: 'LRT Cempaka' },
  { id: 'lrt-cahaya', kind: 'landmark', name: 'twr_lrt_cahaya', bearing: 0, label: 'LRT Cahaya' },
  { id: 'lrt-pandan-indah', kind: 'landmark', name: 'twr_lrt_pandan_indah', bearing: 0, label: 'LRT Pandan Indah' },
  { id: 'batu-caves', kind: 'landmark', name: 'twr_batu_caves', bearing: 0, label: 'Batu Caves' },
  // Derived detail poses (computed at run time from deployed geometry).
  {
    id: 'batu-foot', kind: 'landmark', name: 'twr_batu_caves', pose: 'feature-box',
    rows: [26, 25, 43, 18, 16, 17], side: 'south',
    label: 'Batu Caves foot (gold statue + rainbow stairs)',
  },
  {
    id: 'saloma-fascia', kind: 'landmark', name: 'twr_saloma_link', pose: 'long-side', fill: 0.7,
    label: 'Saloma Link fascia (LED + lattice)',
  },
];

const MOTION = [
  { id: 'saloma-led', kind: 'motion', name: 'twr_saloma_link', pose: 'long-side', fill: 0.7, label: 'Saloma LED breath pair' },
  { id: 'train-cempaka', kind: 'motion', name: 'twr_lrt_cempaka', pose: 'train', label: 'Cempaka consist pair' },
];

function landmarks() { return LANDMARKS; }
function motion() { return MOTION; }

module.exports = { LED_PERIOD_S, MOTION_DT_S, SPEC_DT_S, landmarks, motion };
