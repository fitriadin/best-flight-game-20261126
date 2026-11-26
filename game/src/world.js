// The game's rules and state, with no drawing and no browser in it: the
// plane's flight model, the ring course, the clock, fuel and lives. step()
// advances one fixed step and returns what happened as bit flags, so the
// caller can react without the world knowing about screens or sound.
// Angles are degrees; positions are metres; speeds are knots.

import { MISSION, PLANE, RUNWAY, STEP } from './config.js';

export const EVENT_RING = 1;
export const EVENT_LAND = 2;
export const EVENT_CRASH = 4;
export const EVENT_OVER = 8;
export const EVENT_FUEL = 16;

const KNOTS_TO_MS = 0.514444;
const DEG = Math.PI / 180;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function wrapDegrees(angle) {
  let a = angle % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

/** The runway threshold the plane starts on, and where it must come back to. */
export function runwayStart(terrain) {
  const x = RUNWAY.x;
  const z = RUNWAY.z + RUNWAY.length / 2 - 20;
  return {
    x,
    z,
    y: terrain.heightAt(x, z) + 2,
    heading: RUNWAY.heading,
  };
}

export function createWorld(terrain) {
  const start = runwayStart(terrain);
  const plane = {
    x: start.x,
    y: start.y,
    z: start.z,
    heading: start.heading,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: PLANE.fuel,
  };
  const state = {
    plane,
    score: 0,
    ringsPassed: 0,
    lives: MISSION.lives,
    timeLeft: MISSION.timeLimit,
    elapsed: 0,
    landed: false,
    crashed: false,
    message: '',
    messageTimer: 0,
    terrain,
  };

  /** Where the plane restarts after a crash: the last ring, or the runway. */
  function checkpoint() {
    if (state.ringsPassed === 0) return runwayStart(terrain);
    const ring = terrain.rings[state.ringsPassed - 1];
    return { x: ring.x, z: ring.z + 60, y: ring.y, heading: 0 };
  }

  function reset() {
    const s = runwayStart(terrain);
    plane.x = s.x;
    plane.y = s.y;
    plane.z = s.z;
    plane.heading = s.heading;
    plane.pitch = 0;
    plane.roll = 0;
    plane.speed = 0;
    plane.throttle = 0;
    plane.fuel = PLANE.fuel;
    for (const ring of terrain.rings) ring.passed = false;
    state.score = 0;
    state.ringsPassed = 0;
    state.lives = MISSION.lives;
    state.timeLeft = MISSION.timeLimit;
    state.elapsed = 0;
    state.landed = false;
    state.crashed = false;
    state.message = '';
    state.messageTimer = 0;
  }

  function flyRing(index) {
    const ring = terrain.rings[index];
    if (ring.passed) return 0;
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    const dz = plane.z - ring.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance < MISSION.ringRadius) {
      ring.passed = true;
      state.ringsPassed += 1;
      state.score += MISSION.ringPoints;
      state.message = `Ring ${state.ringsPassed} of ${MISSION.rings}! +${MISSION.ringPoints}`;
      state.messageTimer = 2.2;
      return EVENT_RING;
    }
    return 0;
  }

  function tryLand() {
    // Called with the wheels already on the ground: only the strip, the
    // speed and the attitude decide whether it counts as a landing.
    if (state.ringsPassed < MISSION.rings) return 0;
    const dx = plane.x - RUNWAY.x;
    const dz = plane.z - RUNWAY.z;
    const along = Math.abs(dz) < RUNWAY.length / 2 + 10 && Math.abs(dx) < RUNWAY.width / 2 + 6;
    const gentle = Math.abs(plane.pitch) < 8 && Math.abs(plane.roll) < 20 && plane.speed < 95;
    if (along && gentle) {
      state.landed = true;
      const bonus = MISSION.landingPoints + Math.round(state.timeLeft);
      state.score += bonus;
      state.message = `Landed! +${bonus} bonus`;
      state.messageTimer = 4;
      return EVENT_LAND;
    }
    return 0;
  }

  function crash(reason) {
    state.lives -= 1;
    state.crashed = true;
    state.message = reason;
    state.messageTimer = 2.5;
    if (state.lives <= 0) return EVENT_CRASH | EVENT_OVER;
    const spot = checkpoint();
    plane.x = spot.x;
    plane.y = spot.y;
    plane.z = spot.z;
    plane.heading = spot.heading;
    plane.pitch = 0;
    plane.roll = 0;
    plane.speed = 55;
    plane.throttle = 0.6;
    return EVENT_CRASH;
  }

  /**
   * One fixed step. `stick` is { roll, pitch } in -1..1, `throttle` -1..1
   * (up/down), and `mouse` an optional { x, y } in -1..1 that steers too.
   * With `harmless` set (the title screen's backdrop) the plane flies itself
   * and nothing scores or crashes.
   */
  function step(dt, stick, throttle, harmless) {
    let events = 0;
    if (state.landed) return 0;
    state.elapsed += dt;
    if (!harmless) {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        return EVENT_OVER;
      }
    }

    const rollIn = clamp(stick.roll + (stick.mouseX ?? 0) * 0.6, -1, 1);
    const pitchIn = clamp(stick.pitch + (stick.mouseY ?? 0) * 0.6, -1, 1);

    plane.roll = clamp(plane.roll + rollIn * PLANE.rollRate * dt, -70, 70);
    plane.pitch = clamp(plane.pitch + pitchIn * PLANE.pitchRate * dt, -28, 32);
    // The wings level themselves when the stick is centred.
    if (rollIn === 0) plane.roll *= Math.max(0, 1 - 1.6 * dt);
    if (pitchIn === 0) plane.pitch *= Math.max(0, 1 - 1.2 * dt);

    plane.throttle = clamp(plane.throttle + throttle * 0.55 * dt, 0, 1);
    const target = PLANE.minKnots + plane.throttle * (PLANE.maxKnots - PLANE.minKnots);
    const rate = plane.speed < target ? PLANE.accel : PLANE.accel * 1.4;
    plane.speed += clamp(target - plane.speed, -rate * dt, rate * dt);
    if (plane.speed < PLANE.stallKnots && plane.y > 3) {
      plane.pitch -= 14 * dt * (1 - plane.speed / PLANE.stallKnots);
    }

    // A banked plane turns: the steeper the bank, the tighter the turn.
    plane.heading = wrapDegrees(plane.heading + plane.roll * PLANE.turnFactor * dt);

    const speedMs = plane.speed * KNOTS_TO_MS;
    const headingRad = plane.heading * DEG;
    const pitchRad = plane.pitch * DEG;
    const forward = Math.cos(pitchRad);
    plane.x += Math.sin(headingRad) * forward * speedMs * dt;
    plane.z += -Math.cos(headingRad) * forward * speedMs * dt;
    plane.y += Math.sin(pitchRad) * speedMs * dt;
    // Gravity settles the plane when it is slow and level.
    if (plane.speed < 60) plane.y -= (60 - plane.speed) * 0.06 * dt;

    if (!harmless) {
      plane.fuel = Math.max(0, plane.fuel - PLANE.fuelBurn * plane.throttle * dt);
      if (plane.fuel <= 0 && !(events & EVENT_FUEL)) {
        plane.throttle = 0;
        events |= EVENT_FUEL;
        state.message = 'Out of fuel — glide to the runway!';
        state.messageTimer = 3;
      }
    }

    // Rings, in order: only the next one counts.
    if (state.ringsPassed < MISSION.rings) {
      events |= flyRing(state.ringsPassed);
    }

    const ground = terrain.heightAt(plane.x, plane.z);
    if (plane.y <= ground + 1.5) {
      plane.y = ground + 1.5;
      if (harmless) {
        plane.pitch = Math.max(plane.pitch, 4);
        return events;
      }
      const overStrip = Math.abs(plane.x - RUNWAY.x) < RUNWAY.width / 2 + 6
        && Math.abs(plane.z - RUNWAY.z) < RUNWAY.length / 2 + 10;
      // Gentle contact is a takeoff roll or a touchdown, not a crash — unless
      // the sea is under the wheels, or a steep hillside is right ahead. A
      // landing descent runs about 3 to 6 degrees nose down.
      const gentle = plane.pitch >= -8 && plane.speed <= 100;
      if (gentle) {
        if (ground <= 1 && plane.speed > 60) return events | crash('Ditched in the sea!');
        const ahead = terrain.heightAt(
          plane.x + Math.sin(plane.heading * DEG) * 25,
          plane.z - Math.cos(plane.heading * DEG) * 25,
        );
        if (ground > 1 && plane.speed > 50 && ahead - ground > 8) {
          return events | crash('Crashed into the hills!');
        }
        if (state.ringsPassed >= MISSION.rings) {
          events |= tryLand();
          if (events & EVENT_LAND) return events | EVENT_OVER;
        }
        return events;
      }
      // Hard contact: too fast, too steep, or both.
      if (overStrip && state.ringsPassed >= MISSION.rings) {
        return events | crash('Too fast for the strip — the Skylark ran off!');
      }
      if (ground > 1) return events | crash('Crashed into the hills!');
      if (plane.speed > 60) return events | crash('Ditched in the sea!');
      events |= tryLand();
      if (events & EVENT_LAND) return events | EVENT_OVER;
    }

    if (state.messageTimer > 0) state.messageTimer -= dt;
    return events;
  }

  reset();
  return { state, plane, reset, step, terrain };
}
