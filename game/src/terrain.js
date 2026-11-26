// The Marisol Islands: the heightfield, the ring course and the runway.
// Everything is placed from the seed, so the same seed always builds the
// same archipelago. x is east, z is south, y is up in metres; the sea is y 0.

import { MISSION, RUNWAY, WORLD } from './config.js';
import { createNoise } from './random.js';

/** The islands, as gaussian bumps along the chain (x, z, radius, height). */
const ISLANDS = [
  { x: 0, z: -420, r: 520, h: 96 }, // Marisol, the big one, holds the runway
  { x: -260, z: 120, r: 340, h: 74 },
  { x: 320, z: 420, r: 300, h: 58 },
  { x: -420, z: 760, r: 260, h: 66 },
  { x: 180, z: -980, r: 240, h: 44 },
];

export function createTerrain(random) {
  const hills = createNoise(random, 260);
  const detail = createNoise(random, 90);

  /** The runway sits on a flattened strip, so the plane can sit and land on it. */
  const RUNWAY_ELEVATION = 58;
  function runwayBlend(x, z) {
    // Distance from the runway centreline segment, extended north into the
    // approach corridor so the landing path comes down a flat valley.
    const dz = Math.max(0, Math.abs(z + 535) - 245);
    const distance = Math.hypot(x, dz);
    const t = Math.max(0, Math.min(1, 1 - (distance - 26) / 60));
    return t * t * (3 - 2 * t);
  }

  /** Ground height in metres at (x, z); below 0 is open sea. */
  function heightAt(x, z) {
    let height = -6;
    for (const island of ISLANDS) {
      const dx = (x - island.x) / island.r;
      const dz = (z - island.z) / island.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < 4) height += island.h * Math.exp(-d2 * 1.6);
    }
    const land = Math.max(0, height);
    height += land * (0.35 * hills(x, z) + 0.12 * detail(x, z));
    const blend = runwayBlend(x, z);
    if (blend > 0) height = height * (1 - blend) + RUNWAY_ELEVATION * blend;
    return height;
  }

  function onLand(x, z) {
    return heightAt(x, z) > 1;
  }

  // The ring course: a smooth oval circuit down the island chain and back,
  // each leg turning gently (no hairpins), the last ring lined up with the
  // runway so the landing follows naturally.
  const rings = [];
  const course = [
    { x: -60, z: -140, alt: 130 },
    { x: 200, z: 120, alt: 150 },
    { x: 180, z: 460, alt: 160 },
    { x: -120, z: 680, alt: 150 },
    { x: -420, z: 560, alt: 170 },
    { x: -380, z: 160, alt: 160 },
    { x: -160, z: -120, alt: 140 },
    { x: 0, z: -260, alt: 120 },
  ];
  for (let index = 0; index < MISSION.rings; index += 1) {
    const spot = course[index % course.length];
    const ground = heightAt(spot.x, spot.z);
    rings.push({
      x: spot.x,
      z: spot.z,
      y: Math.max(spot.alt, ground + 55),
      radius: 24,
      passed: false,
    });
  }

  // Puffy clouds that drift slowly over the chain, drawn as soft billboards.
  const clouds = [];
  for (let index = 0; index < 26; index += 1) {
    clouds.push({
      x: (random() - 0.5) * 3600,
      z: -1400 + random() * 2800,
      y: 260 + random() * 160,
      size: 90 + random() * 150,
      speed: 2 + random() * 3,
    });
  }

  // A few sailboats on the water, for scale.
  const boats = [];
  for (let index = 0; index < 9; index += 1) {
    let x = 0;
    let z = 0;
    do {
      x = (random() - 0.5) * 2200;
      z = -1100 + random() * 2200;
    } while (onLand(x, z));
    boats.push({ x, z, heading: random() * 360, speed: 3 + random() * 4 });
  }

  return {
    heightAt,
    onLand,
    rings,
    clouds,
    boats,
    runway: { ...RUNWAY },
    viewDistance: WORLD.viewDistance,
  };
}
