// Drawing only: the world's state and the current screen in, pixels out.
// The view is a real 3D projection: the terrain is a heightfield mesh drawn
// back to front, the rings are circles in the sky, the runway a strip on the
// big island. The 1280x720 playfield is scaled to fit the window and
// centred, the margin filled with the backdrop colour.

import { FIELD, FONT, MISSION, PALETTE, RUNWAY } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const DEG = Math.PI / 180;
const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

/** Ground colour by height, with a slope shade: sand, grass, rock, snow. */
function groundColour(height, slope) {
  let base;
  if (height < 2.5) base = PALETTE.sand;
  else if (height < 42) base = slope > 0.55 ? PALETTE.grassDark : PALETTE.grass;
  else if (height < 72) base = slope > 0.5 ? PALETTE.rock : PALETTE.grassDark;
  else if (height < 92) base = PALETTE.rock;
  else base = PALETTE.snow;
  if (height >= 2.5 && height < 42 && ((Math.floor(height * 7) % 5) === 0)) base = PALETTE.field;
  return shade(base, 1 - Math.min(0.28, slope * 0.22));
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const focal = FIELD.height * 0.72;
  const centreX = FIELD.width / 2;
  const centreY = FIELD.height / 2;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = size + (weight ?? '');
    if (!fonts.has(key)) fonts.set(key, `${weight ?? 400} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** Build the camera basis from the plane: forward, right and up vectors. */
  function cameraBasis(plane, chase) {
    const h = plane.heading * DEG;
    const p = plane.pitch * DEG;
    // In chase view the camera takes only half the roll, so the plane herself
    // visibly banks against a tilting world; in the cockpit you feel it all.
    const r = plane.roll * DEG * (chase ? 0.5 : 1);
    const forward = [
      Math.sin(h) * Math.cos(p),
      Math.sin(p),
      -Math.cos(h) * Math.cos(p),
    ];
    const right0 = [Math.cos(h), 0, Math.sin(h)];
    const up0 = [-Math.sin(h) * Math.sin(p), Math.cos(p), Math.cos(h) * Math.sin(p)];
    const cosR = Math.cos(r);
    const sinR = Math.sin(r);
    const right = [
      right0[0] * cosR + up0[0] * sinR,
      right0[1] * cosR + up0[1] * sinR,
      right0[2] * cosR + up0[2] * sinR,
    ];
    const up = [
      up0[0] * cosR - right0[0] * sinR,
      up0[1] * cosR - right0[1] * sinR,
      up0[2] * cosR - right0[2] * sinR,
    ];
    let eye = [plane.x, plane.y, plane.z];
    if (chase) {
      // Behind and above the plane, looking along its nose.
      eye = [
        plane.x - forward[0] * 15,
        plane.y - forward[1] * 15 + 4.2,
        plane.z - forward[2] * 15,
      ];
    }
    return { forward, right, up, eye };
  }

  /** Project a world point to playfield pixels, or null when behind us. */
  function project(basis, x, y, z) {
    const dx = x - basis.eye[0];
    const dy = y - basis.eye[1];
    const dz = z - basis.eye[2];
    const cx = dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2];
    const cy = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2];
    const cz = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
    if (cz < 1.5) return null;
    const s = focal / cz;
    return { x: centreX + cx * s, y: centreY - cy * s, s, depth: cz };
  }

  function drawSky(basis, plane, time) {
    const horizonY = centreY - Math.tan(plane.pitch * DEG) * focal;
    const sky = context.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.45, PALETTE.skyMid);
    sky.addColorStop(0.62, PALETTE.skyLow);
    sky.addColorStop(1, PALETTE.seaDeep);
    context.fillStyle = sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // The sun, low in the west, with a soft halo.
    const sunDir = [-0.62, 0.34, -0.42];
    const sun = project(basis, basis.eye[0] + sunDir[0] * 4000, basis.eye[1] + sunDir[1] * 4000, basis.eye[2] + sunDir[2] * 4000);
    if (sun) {
      const glow = context.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 120);
      glow.addColorStop(0, 'rgba(255, 243, 196, 0.95)');
      glow.addColorStop(0.25, 'rgba(255, 220, 140, 0.45)');
      glow.addColorStop(1, 'rgba(255, 220, 140, 0)');
      context.fillStyle = glow;
      context.fillRect(sun.x - 120, sun.y - 120, 240, 240);
      context.fillStyle = PALETTE.sun;
      context.beginPath();
      context.arc(sun.x, sun.y, 22, 0, Math.PI * 2);
      context.fill();
    }
    // Open sea below the horizon until the mesh covers it.
    context.fillStyle = PALETTE.sea;
    context.fillRect(0, Math.max(0, horizonY), FIELD.width, FIELD.height - Math.max(0, horizonY));
    void time;
  }

  function drawClouds(basis, clouds) {
    for (const cloud of clouds) {
      const p = project(basis, cloud.x, cloud.y, cloud.z);
      if (!p) continue;
      const w = cloud.size * p.s * 0.9;
      const h = w * 0.32;
      context.fillStyle = 'rgba(255, 255, 255, 0.85)';
      context.beginPath();
      context.ellipse(p.x, p.y, w, h, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255, 255, 255, 0.6)';
      context.beginPath();
      context.ellipse(p.x - w * 0.4, p.y + h * 0.25, w * 0.55, h * 0.7, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTerrain(basis, terrain) {
    const h = basis.forward[1];
    const heading = Math.atan2(basis.forward[0], -basis.forward[2]);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const across = 36;
    const deep = 24;
    const near = 10;
    const far = terrain.viewDistance;
    // Projected grid points, far row first in memory; drawn far to near.
    const grid = [];
    for (let j = 0; j < deep; j += 1) {
      const t = j / (deep - 1);
      const d = near + (far - near) * Math.pow(t, 1.5);
      const half = d * 0.85;
      const row = [];
      for (let i = 0; i < across; i += 1) {
        const l = -half + (2 * half * i) / (across - 1);
        const x = basis.eye[0] + fx * d + rx * l;
        const z = basis.eye[2] + fz * d + rz * l;
        const y = terrain.heightAt(x, z);
        row.push({ p: project(basis, x, y, z), y, x, z });
      }
      grid.push(row);
    }
    void h;
    for (let j = deep - 2; j >= 0; j -= 1) {
      for (let i = 0; i < across - 1; i += 1) {
        const a = grid[j][i];
        const b = grid[j][i + 1];
        const c = grid[j + 1][i + 1];
        const dpt = grid[j + 1][i];
        if (!a.p || !b.p || !c.p || !dpt.p) continue;
        const slope = Math.abs(a.y - c.y) / 60 + Math.abs(b.y - dpt.y) / 60;
        const avg = (a.y + b.y + c.y + dpt.y) / 4;
        if (avg < 0.5) {
          // Open water: one calm colour, darkening slightly with distance.
          context.fillStyle = shade(PALETTE.sea, 1 - (j / deep) * 0.25);
        } else {
          context.fillStyle = groundColour(avg, slope);
        }
        context.beginPath();
        context.moveTo(a.p.x, a.p.y);
        context.lineTo(b.p.x, b.p.y);
        context.lineTo(c.p.x, c.p.y);
        context.lineTo(dpt.p.x, dpt.p.y);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawRunway(basis, terrain) {
    const r = terrain.runway;
    const dir = [Math.sin(r.heading * DEG), -Math.cos(r.heading * DEG)];
    const side = [Math.cos(r.heading * DEG), Math.sin(r.heading * DEG)];
    const halfL = r.length / 2;
    const halfW = r.width / 2;
    const corner = (along, across) => {
      const x = r.x + dir[0] * along + side[0] * across;
      const z = r.z + dir[1] * along + side[1] * across;
      return project(basis, x, terrain.heightAt(x, z) + 0.4, z);
    };
    const c1 = corner(-halfL, -halfW);
    const c2 = corner(halfL, -halfW);
    const c3 = corner(halfL, halfW);
    const c4 = corner(-halfL, halfW);
    if (!c1 || !c2 || !c3 || !c4) return;
    context.fillStyle = PALETTE.runway;
    context.beginPath();
    context.moveTo(c1.x, c1.y);
    context.lineTo(c2.x, c2.y);
    context.lineTo(c3.x, c3.y);
    context.lineTo(c4.x, c4.y);
    context.closePath();
    context.fill();
    // Centreline dashes and the two thresholds.
    context.strokeStyle = PALETTE.runwayMark;
    context.lineWidth = 2;
    for (let along = -halfL + 18; along < halfL - 10; along += 26) {
      const p1 = corner(along, 0);
      const p2 = corner(along + 13, 0);
      if (!p1 || !p2) continue;
      context.beginPath();
      context.moveTo(p1.x, p1.y);
      context.lineTo(p2.x, p2.y);
      context.stroke();
    }
    for (const end of [-halfL + 6, halfL - 6]) {
      const p1 = corner(end, -halfW + 2);
      const p2 = corner(end, halfW - 2);
      if (!p1 || !p2) continue;
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(p1.x, p1.y);
      context.lineTo(p2.x, p2.y);
      context.stroke();
    }
  }

  function drawRings(basis, terrain, time) {
    const rings = terrain.rings;
    for (let index = 0; index < rings.length; index += 1) {
      const ring = rings[index];
      const next = index === 0 || rings[index - 1].passed;
      if (ring.passed) continue;
      // The ring faces the flight path: toward the next ring, or the runway.
      const target = index + 1 < rings.length ? rings[index + 1] : { x: RUNWAY.x, z: RUNWAY.z, y: 60 };
      const dx = target.x - ring.x;
      const dz = target.z - ring.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;
      const pts = [];
      for (let k = 0; k <= 28; k += 1) {
        const a = (k / 28) * Math.PI * 2;
        const px = ring.x + nx * 0 + Math.cos(a) * ring.radius * -nz;
        const pz = ring.z + Math.cos(a) * ring.radius * nx;
        const py = ring.y + Math.sin(a) * ring.radius;
        pts.push(project(basis, px, py, pz));
      }
      if (pts.some((p) => p === null)) continue;
      const pulse = next ? 0.75 + 0.25 * Math.sin(time * 5) : 0.5;
      const colour = next ? PALETTE.ringNext : '#7fd4e8';
      context.lineJoin = 'round';
      context.strokeStyle = colour;
      context.globalAlpha = 0.28 * pulse + 0.1;
      context.lineWidth = 14;
      context.beginPath();
      pts.forEach((p, i) => (i === 0 ? context.moveTo(p.x, p.y) : context.lineTo(p.x, p.y)));
      context.closePath();
      context.stroke();
      context.globalAlpha = 0.95 * pulse + 0.05;
      context.lineWidth = 4;
      context.stroke();
      context.globalAlpha = 1;
      if (next) {
        const label = project(basis, ring.x, ring.y + ring.radius + 14, ring.z);
        if (label) text(`RING ${index + 1}`, label.x, label.y, 20, PALETTE.ringNext, 'center', 700);
      }
    }
  }

  function drawBoats(basis, terrain) {
    for (const boat of terrain.boats) {
      const p = project(basis, boat.x, 2, boat.z);
      if (!p) continue;
      const size = clamp(26 * p.s, 2, 26);
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(p.x, p.y - size * 1.6);
      context.lineTo(p.x - size * 0.5, p.y);
      context.lineTo(p.x + size * 0.5, p.y);
      context.closePath();
      context.fill();
      context.fillStyle = '#7a4a21';
      context.fillRect(p.x - size * 0.7, p.y, size * 1.4, size * 0.22);
    }
  }

  /** The Skylark herself, seen from behind in chase view, banked with the roll. */
  function drawPlane(plane, time, cy) {
    const cx = centreX;
    const cy0 = cy ?? FIELD.height * 0.56;
    context.save();
    context.translate(cx, cy0);
    // Banked with the half of the roll the camera did not take.
    context.rotate(plane.roll * DEG * 0.5);
    // Spinning propeller disc, seen edge-on from behind as a bright halo.
    context.globalAlpha = 0.35;
    context.fillStyle = '#dfe8f2';
    context.beginPath();
    context.ellipse(0, -118, 10, 74, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    // Main wings, with the red-white livery and lit wingtip lights.
    context.fillStyle = PALETTE.plane;
    context.beginPath();
    context.moveTo(-218, -58);
    context.quadraticCurveTo(-120, -78, -34, -64);
    context.lineTo(34, -64);
    context.quadraticCurveTo(120, -78, 218, -58);
    context.lineTo(204, -38);
    context.quadraticCurveTo(110, -48, 30, -44);
    context.lineTo(-30, -44);
    context.quadraticCurveTo(-110, -48, -204, -38);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.planeTrim;
    context.fillRect(-218, -58, 14, 18);
    context.fillRect(204, -58, 14, 18);
    // Tailplane and fin.
    context.fillStyle = PALETTE.planeDark;
    context.beginPath();
    context.moveTo(-72, 96);
    context.lineTo(-30, 62);
    context.lineTo(30, 62);
    context.lineTo(72, 96);
    context.lineTo(58, 104);
    context.lineTo(-58, 104);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(-14, 62);
    context.lineTo(0, -6);
    context.lineTo(14, 62);
    context.closePath();
    context.fill();
    // Fuselage, tapering to the nose, with a white cheatline.
    const body = context.createLinearGradient(-26, 0, 26, 0);
    body.addColorStop(0, PALETTE.planeDark);
    body.addColorStop(0.5, PALETTE.plane);
    body.addColorStop(1, PALETTE.planeDark);
    context.fillStyle = body;
    context.beginPath();
    context.moveTo(-24, 108);
    context.quadraticCurveTo(-30, 20, -18, -78);
    context.quadraticCurveTo(-8, -104, 0, -104);
    context.quadraticCurveTo(8, -104, 18, -78);
    context.quadraticCurveTo(30, 20, 24, 108);
    context.quadraticCurveTo(0, 118, -24, 108);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.planeTrim;
    context.fillRect(-24, -30, 48, 10);
    // Wingtip nav lights: red port, green starboard, blinking white tail.
    context.fillStyle = '#ff3b30';
    context.beginPath();
    context.arc(-214, -48, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#2fd35a';
    context.beginPath();
    context.arc(214, -48, 6, 0, Math.PI * 2);
    context.fill();
    if (Math.floor(time * 1.6) % 2 === 0) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(0, 112, 5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  /** One lit round gauge: face, ticks, needle and a glowing label. */
  function drawGauge(cx, cy, radius, label, value, min, max, unit) {
    context.fillStyle = PALETTE.gaugeFace;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.stroke();
    context.strokeStyle = PALETTE.gaugeLit;
    context.lineWidth = 2;
    for (let tick = 0; tick <= 10; tick += 1) {
      const a = (-225 + tick * 27) * DEG;
      const inner = radius - (tick % 5 === 0 ? 12 : 7);
      context.beginPath();
      context.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      context.lineTo(cx + Math.cos(a) * (radius - 4), cy + Math.sin(a) * (radius - 4));
      context.stroke();
    }
    const frac = clamp((value - min) / (max - min), 0, 1);
    const angle = (-225 + frac * 270) * DEG;
    context.strokeStyle = PALETTE.gaugeAmber;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(cx, cy);
    context.lineTo(cx + Math.cos(angle) * (radius - 10), cy + Math.sin(angle) * (radius - 10));
    context.stroke();
    context.fillStyle = PALETTE.gaugeLit;
    context.beginPath();
    context.arc(cx, cy, 4, 0, Math.PI * 2);
    context.fill();
    text(label, cx, cy + radius + 18, 13, PALETTE.gaugeLit, 'center', 700);
    text(`${Math.round(value)}${unit}`, cx, cy + 6, 15, PALETTE.text, 'center', 700);
  }

  /** The attitude indicator: a rolling artificial horizon with a fixed plane. */
  function drawAttitude(cx, cy, radius, plane) {
    context.save();
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.clip();
    context.translate(cx, cy);
    context.rotate(-plane.roll * DEG);
    const pitchPx = clamp(plane.pitch, -30, 30) * (radius / 30);
    context.fillStyle = '#3f8fd2';
    context.fillRect(-radius, -radius + pitchPx - radius, radius * 2, radius * 2);
    context.fillStyle = '#8a6b46';
    context.fillRect(-radius, pitchPx, radius * 2, radius * 2);
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-radius, pitchPx);
    context.lineTo(radius, pitchPx);
    context.stroke();
    context.restore();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.stroke();
    // The fixed little plane that never moves.
    context.fillStyle = PALETTE.gold;
    context.fillRect(cx - 16, cy - 2, 12, 4);
    context.fillRect(cx + 4, cy - 2, 12, 4);
    context.fillRect(cx - 2, cy - 2, 4, 4);
    text('ATTITUDE', cx, cy + radius + 18, 13, PALETTE.gaugeLit, 'center', 700);
  }

  /** The cockpit: canopy frame, glare shield and a lit six-pack of gauges. */
  function drawCockpit(state, plane) {
    // Canopy pillars and the top frame, dark against the sky.
    context.fillStyle = '#141a26';
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(150, 0);
    context.lineTo(90, 120);
    context.lineTo(0, 150);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(FIELD.width, 0);
    context.lineTo(FIELD.width - 150, 0);
    context.lineTo(FIELD.width - 90, 120);
    context.lineTo(FIELD.width, 150);
    context.closePath();
    context.fill();
    context.fillRect(0, 0, FIELD.width, 14);
    // Glare shield and the instrument panel.
    context.fillStyle = '#1a2230';
    context.fillRect(0, 500, FIELD.width, 220);
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 516, FIELD.width, 204);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(0, 516, FIELD.width, 204);
    const altFt = Math.max(0, plane.y * 3.28084);
    drawAttitude(250, 612, 52, plane);
    drawGauge(400, 612, 46, 'AIRSPEED', plane.speed, 0, 180, ' kt');
    drawGauge(550, 612, 46, 'ALTITUDE', altFt, 0, 3000, ' ft');
    drawGauge(700, 612, 46, 'HEADING', (plane.heading + 360) % 360, 0, 360, '°');
    drawGauge(850, 612, 46, 'FUEL', plane.fuel, 0, 100, '%');
    drawGauge(1000, 612, 46, 'THROTTLE', plane.throttle * 100, 0, 100, '%');
    // The yoke, low and centre.
    context.fillStyle = '#2b3548';
    context.beginPath();
    context.arc(640, 700, 26, Math.PI, 0);
    context.fill();
    context.fillRect(634, 700, 12, 20);
  }

  function compassStrip(heading) {
    const labels = [
      [0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'],
      [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW'],
    ];
    const width = 420;
    const x0 = centreX - width / 2;
    context.fillStyle = 'rgba(10, 16, 28, 0.55)';
    context.fillRect(x0 - 10, 8, width + 20, 44);
    for (const [deg, label] of labels) {
      let diff = ((deg - heading + 540) % 360) - 180;
      if (Math.abs(diff) > 90) continue;
      const x = centreX + (diff / 90) * (width / 2);
      text(label, x, 38, diff === 0 ? 20 : 16, diff === 0 ? PALETTE.gold : PALETTE.text, 'center', diff === 0 ? 700 : 400);
    }
    context.fillStyle = PALETTE.gold;
    context.beginPath();
    context.moveTo(centreX - 7, 8);
    context.lineTo(centreX + 7, 8);
    context.lineTo(centreX, 18);
    context.closePath();
    context.fill();
  }

  function drawHud(state, plane, cockpit) {
    const altFt = Math.max(0, Math.round(plane.y * 3.28084));
    const hdg = Math.round(((plane.heading % 360) + 360) % 360);
    const top = cockpit ? 24 : 16;
    // Big readable flight numbers, top left: three columns, label over value.
    context.fillStyle = 'rgba(10, 16, 28, 0.55)';
    context.fillRect(12, top - 6, 300, 96);
    text('ALT', 24, top + 22, 14, PALETTE.muted, 'left', 700);
    text(`${altFt.toLocaleString('en-US')} ft`, 24, top + 52, 26, PALETTE.text, 'left', 700);
    text('SPD', 132, top + 22, 14, PALETTE.muted, 'left', 700);
    text(`${Math.round(plane.speed)} kt`, 132, top + 52, 26, PALETTE.text, 'left', 700);
    text('HDG', 232, top + 22, 14, PALETTE.muted, 'left', 700);
    text(`${String(hdg).padStart(3, '0')}°`, 232, top + 52, 26, PALETTE.text, 'left', 700);
    compassStrip(plane.heading);
    // Score, rings and the clock, top right.
    const mins = Math.floor(state.timeLeft / 60);
    const secs = Math.floor(state.timeLeft % 60);
    const clock = `${mins}:${String(secs).padStart(2, '0')}`;
    context.fillStyle = 'rgba(10, 16, 28, 0.55)';
    context.fillRect(FIELD.width - 312, top - 6, 300, 96);
    text('SCORE', FIELD.width - 300, top + 22, 14, PALETTE.muted, 'left', 700);
    text(String(state.score), FIELD.width - 300, top + 50, 26, PALETTE.text, 'left', 700);
    text(`RINGS ${state.ringsPassed}/${MISSION.rings}`, FIELD.width - 190, top + 50, 22, PALETTE.gold, 'left', 700);
    text('TIME', FIELD.width - 300, top + 76, 14, PALETTE.muted, 'left', 700);
    text(clock, FIELD.width - 240, top + 76, 20, state.timeLeft < 30 ? PALETTE.danger : PALETTE.text, 'left', 700);
    text(`LIVES ${'●'.repeat(state.lives)}${'○'.repeat(MISSION.lives - state.lives)}`, FIELD.width - 150, top + 76, 16, PALETTE.text, 'left', 700);
    // Throttle bar, bottom left; fuel bar under it.
    const barY = FIELD.height - (cockpit ? 236 : 44);
    context.fillStyle = 'rgba(10, 16, 28, 0.55)';
    context.fillRect(12, barY - 8, 220, 52);
    text('THR', 20, barY + 14, 13, PALETTE.muted, 'left', 700);
    context.fillStyle = '#243044';
    context.fillRect(64, barY + 2, 150, 12);
    context.fillStyle = PALETTE.gaugeLit;
    context.fillRect(64, barY + 2, 150 * plane.throttle, 12);
    text('FUEL', 20, barY + 38, 13, PALETTE.muted, 'left', 700);
    context.fillStyle = '#243044';
    context.fillRect(64, barY + 26, 150, 12);
    context.fillStyle = plane.fuel < 20 ? PALETTE.danger : PALETTE.gaugeAmber;
    context.fillRect(64, barY + 26, 150 * (plane.fuel / 100), 12);
    // The next ring's bearing, as a chevron pointing the way.
    const next = state.terrain.rings[state.ringsPassed];
    if (next && !state.landed) {
      const dx = next.x - plane.x;
      const dz = next.z - plane.z;
      const bearing = (Math.atan2(dx, -dz) / DEG + 360) % 360;
      const diff = ((bearing - plane.heading + 540) % 360) - 180;
      const arrowX = centreX + clamp(diff / 60, -1, 1) * 320;
      context.fillStyle = PALETTE.ringNext;
      context.beginPath();
      context.moveTo(arrowX, 84);
      context.lineTo(arrowX - 12, 104);
      context.lineTo(arrowX + 12, 104);
      context.closePath();
      context.fill();
      text(`NEXT RING ${Math.round(Math.hypot(dx, dz))}m`, arrowX, 124, 15, PALETTE.ringNext, 'center', 700);
    }
    if (state.landed) {
      text('LANDED — MISSION COMPLETE', centreX, 150, 26, PALETTE.gold, 'center', 700);
    } else if (state.ringsPassed >= MISSION.rings) {
      text('ALL RINGS DONE — LAND ON THE RUNWAY', centreX, 150, 22, PALETTE.gold, 'center', 700);
    }
    if (state.messageTimer > 0) {
      text(state.message, centreX, 190, 24, PALETTE.text, 'center', 700);
    }
    // Centre reticle, only in chase view.
    if (!cockpit) {
      context.strokeStyle = 'rgba(255,255,255,0.75)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(centreX, FIELD.height * 0.44, 14, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(centreX - 22, FIELD.height * 0.44);
      context.lineTo(centreX - 16, FIELD.height * 0.44);
      context.moveTo(centreX + 16, FIELD.height * 0.44);
      context.lineTo(centreX + 22, FIELD.height * 0.44);
      context.stroke();
    }
  }

  function drawPanel(title, lines, prompt, topY) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = topY ?? (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(16, 22, 36, 0.88)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center', 700);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center', 700);
  }

  const TITLE_LINES = [
    'Fly the Skylark through all 8 rings over the Marisol Islands,',
    'then bring her home to the runway before the clock runs out.',
    'Steer with ← → ↑ ↓ or A D W S · Shift / Ctrl throttle · C camera',
    'Hold the mouse button and drag to steer · P pauses · M mutes sound',
    '',
  ];
  const PAUSED_LINES = ['The islands will wait for you.'];
  const OVER_LINES = ['', ''];

  /** Paint one frame: sky, sea, terrain, runway, rings, plane, HUD, panels. */
  function draw(state, screen, best, cockpit, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    const plane = state.plane;
    const basis = cameraBasis(plane, !cockpit);
    drawSky(basis, plane, time);
    drawClouds(basis, state.terrain.clouds);
    drawTerrain(basis, state.terrain);
    drawRunway(basis, state.terrain);
    drawRings(basis, state.terrain, time);
    drawBoats(basis, state.terrain);
    if (!cockpit) drawPlane(plane, time, screen === SCREEN_TITLE ? FIELD.height * 0.8 : undefined);
    if (cockpit) drawCockpit(state, plane);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = best > 0 ? `Best score ${best}` : 'A tiny prop plane, eight golden rings, one island runway.';
      // The panel rides high so the Skylark shows below it on the strip.
      drawPanel('SKYLARK COURIER', TITLE_LINES, 'Press Space or click to fly', 48);
      return;
    }
    drawHud(state, plane, cockpit);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to keep flying');
    else if (screen === SCREEN_OVER) {
      const done = state.landed;
      OVER_LINES[0] = done ? `Mission complete — score ${state.score}` : `Score ${state.score} · Rings ${state.ringsPassed}/${MISSION.rings}`;
      OVER_LINES[1] = `Best ${Math.max(best, state.score)}`;
      drawPanel(done ? 'Mission Complete' : 'Flight Over', OVER_LINES, 'Press Space to fly again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
