// The screenshot scenes behind ?shot=start|play|cockpit|end. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (aim at the next ring, keep the wings level,
// hold the throttle), so the frame is what a short game really looks like
// and the same seed always gives the same frame.

import { STEP } from './config.js';
import { EVENT_LAND, EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 34;
const COCKPIT_SECONDS = 30;
const END_LIMIT_SECONDS = 600;
const SAMPLE = 1 / 30;

/** Steer toward a point: roll to turn, pitch to climb or dive at it. The bank
 * is damped (never full stick for a small error) and the throttle eases off
 * as the target nears, so the turn tightens and the plane flies through the
 * ring instead of orbiting it. */
function autopilot(plane, target, throttle) {
  const dx = target.x - plane.x;
  const dy = target.y - plane.y;
  const dz = target.z - plane.z;
  const distance = Math.hypot(dx, dy, dz) || 1;
  const wantHeading = (Math.atan2(dx, -dz) * 180) / Math.PI;
  let headingError = wantHeading - plane.heading;
  while (headingError > 180) headingError -= 360;
  while (headingError < -180) headingError += 360;
  const wantPitch = (Math.asin(Math.max(-0.6, Math.min(0.6, dy / distance))) * 180) / Math.PI;
  // A PD controller: the stick is a deflection, the roll is its integral and
  // the heading is the roll's integral, so steering on the heading error
  // alone oscillates — the bank swings to its limit and the plane weaves.
  // The -roll term damps that swing and settles the wings on the target.
  const roll = Math.max(-0.6, Math.min(0.6, headingError / 35 - plane.roll / 40));
  const pitch = Math.max(-1, Math.min(1, (wantPitch - plane.pitch) / 8));
  let power = throttle ?? 1;
  if (distance < 260) power = Math.min(power, 0.55);
  if (distance < 130) power = Math.min(power, 0.45);
  // A target behind the plane means a big turn: slow down to tighten it.
  if (Math.abs(headingError) > 90) power = Math.min(power, 0.4);
  // The world's throttle input is a rate, not a target: steer the throttle
  // toward the wanted power instead of adding it.
  const throttleRate = Math.max(-1, Math.min(1, (power - plane.throttle) * 3));
  // Close in and lined up: level the wings and fly straight through the
  // ring, instead of circling it at the minimum turn radius.
  if (distance < 120 && Math.abs(headingError) < 30) {
    const level = Math.max(-1, Math.min(1, -plane.roll / 25));
    return { roll: level, pitch, throttle: throttleRate, mouseX: 0, mouseY: 0 };
  }
  return { roll, pitch, throttle: throttleRate, mouseX: 0, mouseY: 0 };
}

function flyFor(world, seconds, targetFor, cockpit) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const target = targetFor(world);
    const stick = autopilot(world.plane, target);
    const events = world.step(STEP, stick, stick.throttle, false);
    if (events & EVENT_OVER) break;
    void cockpit;
  }
}

/**
 * Set `world` to the named scene (start, play, cockpit or end; any other name
 * is start) and return the screen to draw over it, the best score to show
 * and whether the shot is in the cockpit.
 */
export function stageShot(name, world) {
  world.reset();
  const rings = world.terrain.rings;
  if (name === 'play') {
    flyFor(world, PLAY_SECONDS, (w) => rings[w.state.ringsPassed] ?? rings[rings.length - 1]);
    return { screen: SCREEN_PLAY, best: world.state.score, cockpit: false };
  }
  if (name === 'cockpit') {
    flyFor(world, COCKPIT_SECONDS, (w) => rings[w.state.ringsPassed] ?? rings[rings.length - 1]);
    return { screen: SCREEN_PLAY, best: world.state.score, cockpit: true };
  }
  if (name === 'end') {
    // Fly the whole course, then land on a proper pattern: downwind north of
    // the strip at altitude, a steady 180-degree turn onto the runway
    // heading, a base leg that lines the plane up on the centreline, and
    // only then a glide down the valley to the threshold. Descending while
    // still turning is what used to fly the Skylark into the hills.
    const runwayY = world.terrain.heightAt(0, -420);
    const holdY = runwayY + 75;
    let phase = 'downwind';
    let phaseTime = 0;
    let lives = world.state.lives;
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      if (world.state.lives < lives) {
        // A crash sends the plane back to the last ring: restart the pattern.
        lives = world.state.lives;
        phase = 'downwind';
        phaseTime = 0;
      }
      phaseTime += STEP;
      let target = null;
      let throttle = 1;
      let stick = null;
      if (world.state.ringsPassed < rings.length) {
        target = rings[world.state.ringsPassed];
        // The pattern timer only runs once the rings are done.
        phaseTime = 0;
      } else if (phase === 'downwind') {
        target = { x: -200, z: -1000, y: runwayY + 30 };
        throttle = 0.6;
        const toPoint = Math.hypot(world.plane.x + 200, world.plane.z + 1000);
        if (toPoint < 120 || phaseTime > 40) {
          phase = 'turn';
          phaseTime = 0;
        }
      } else if (phase === 'climb') {
        // A missed approach climbs straight ahead to a safe height before
        // turning back for another try — never turn at two metres.
        target = { x: world.plane.x, z: world.plane.z + 400, y: holdY };
        throttle = 1;
        if (world.plane.y > holdY - 5 || phaseTime > 10) {
          phase = 'downwind';
          phaseTime = 0;
        }
      } else if (phase === 'turn') {
        // A steady right turn at altitude until the nose points south. The
        // stick is a deflection, not a bank angle: hold a 42-degree bank by
        // steering the roll toward it, or the roll pegs at its limit.
        const wantRoll = 42;
        const rollIn = Math.max(-1, Math.min(1, (wantRoll - world.plane.roll) / 25));
        const rate = Math.max(-1, Math.min(1, (0.5 - world.plane.throttle) * 3));
        stick = { roll: rollIn, pitch: 0, throttle: rate, mouseX: 0, mouseY: 0 };
        const hdgErr = Math.abs(((180 - world.plane.heading + 540) % 360) - 180);
        if (hdgErr < 15 || phaseTime > 12) {
          phase = 'base';
          phaseTime = 0;
        }
      } else if (phase === 'base') {
        target = { x: 0, z: -800, y: runwayY + 30 };
        throttle = 0.5;
        const toPoint = Math.hypot(world.plane.x, world.plane.z + 800);
        const hdgErr = Math.abs(((180 - world.plane.heading + 540) % 360) - 180);
        // Do not start the descent until the wings are level and the nose
        // points down the runway: entering final banked is what used to
        // throw the Skylark eighty metres off the centreline.
        const settled = toPoint < 120 && Math.abs(world.plane.x) < 40
          && hdgErr < 15 && Math.abs(world.plane.roll) < 12;
        if (settled || phaseTime > 30) {
          phase = 'final';
          phaseTime = 0;
        }
      } else {
        // The glide aims at the threshold itself, a fixed point: the plane
        // flies a straight line down to it and touches the strip. Aiming at
        // the runway centre with an altitude that moves as it nears leaves
        // the plane twenty metres high over the strip, still flying, and it
        // turns back low and hits the hillside. Past the threshold, aim
        // down the strip so the plane keeps rolling south onto it; past the
        // far end it climbs straight ahead and tries the pattern again.
        if (world.plane.z > -280) {
          phase = 'climb';
          phaseTime = 0;
        }
        // The target sits ON the ground, not above it: the plane must descend
        // through the touchdown height, or it flies the whole strip half a
        // metre too high and never lands.
        target = world.plane.z > -550
          ? { x: 0, z: -300, y: runwayY }
          : { x: 0, z: -540, y: runwayY };
        throttle = 0.3;
      }
      if (!stick) stick = autopilot(world.plane, target, throttle);
      const events = world.step(STEP, stick, stick.throttle, false);
      if (events & (EVENT_OVER | EVENT_LAND)) break;
    }
    const done = world.state.landed;
    return { screen: done ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score, cockpit: false };
  }
  // start: a few seconds of the title backdrop — the plane idling on the strip.
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    world.step(STEP, { roll: 0, pitch: 0, throttle: 0, mouseX: 0, mouseY: 0 }, 0, true);
  }
  return { screen: SCREEN_TITLE, best: 0, cockpit: false };
}
