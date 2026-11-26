// Keyboard and pointer input. Held keys give a stick position; one-shot
// presses (start, pause, camera) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted
// twice. The mouse steers too: hold the left button and move the pointer,
// or just move it — the offset from where the button went down is the stick.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CAMERA = 4;

const ROLL_LEFT = new Set(['ArrowLeft', 'KeyA']);
const ROLL_RIGHT = new Set(['ArrowRight', 'KeyD']);
const PITCH_UP = new Set(['ArrowDown', 'KeyS']);
const PITCH_DOWN = new Set(['ArrowUp', 'KeyW']);
const THROTTLE_UP = new Set(['ShiftLeft', 'ShiftRight', 'KeyE']);
const THROTTLE_DOWN = new Set(['ControlLeft', 'ControlRight', 'KeyQ']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CAMERA = new Set(['KeyC', 'KeyV']);

export function createInput(canvas) {
  let rollLeft = false;
  let rollRight = false;
  let pitchUp = false;
  let pitchDown = false;
  let throttleUp = false;
  let throttleDown = false;
  let actions = 0;
  let mouse = { active: false, x: 0, y: 0 };
  let mouseDown = null;

  window.addEventListener('keydown', (event) => {
    if (ROLL_LEFT.has(event.code)) rollLeft = true;
    else if (ROLL_RIGHT.has(event.code)) rollRight = true;
    else if (PITCH_UP.has(event.code)) pitchUp = true;
    else if (PITCH_DOWN.has(event.code)) pitchDown = true;
    else if (THROTTLE_UP.has(event.code)) throttleUp = true;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (CAMERA.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CAMERA;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (ROLL_LEFT.has(event.code)) rollLeft = false;
    else if (ROLL_RIGHT.has(event.code)) rollRight = false;
    else if (PITCH_UP.has(event.code)) pitchUp = false;
    else if (PITCH_DOWN.has(event.code)) pitchDown = false;
    else if (THROTTLE_UP.has(event.code)) throttleUp = false;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    rollLeft = rollRight = pitchUp = pitchDown = false;
    throttleUp = throttleDown = false;
    mouseDown = null;
    mouse.active = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    mouseDown = { x: event.clientX, y: event.clientY };
    mouse.active = true;
    mouse.x = 0;
    mouse.y = 0;
  });
  window.addEventListener('pointermove', (event) => {
    if (!mouseDown) return;
    mouse.x = Math.max(-1, Math.min(1, (event.clientX - mouseDown.x) / 260));
    mouse.y = Math.max(-1, Math.min(1, (event.clientY - mouseDown.y) / 200));
  });
  window.addEventListener('pointerup', () => {
    mouseDown = null;
    mouse.active = false;
    mouse.x = 0;
    mouse.y = 0;
  });

  return {
    /** Stick position: roll and pitch in -1..1, throttle in -1..1. */
    stick() {
      return {
        roll: (rollRight ? 1 : 0) - (rollLeft ? 1 : 0),
        pitch: (pitchUp ? 1 : 0) - (pitchDown ? 1 : 0),
        throttle: (throttleUp ? 1 : 0) - (throttleDown ? 1 : 0),
        mouseX: mouse.active ? mouse.x : 0,
        mouseY: mouse.active ? mouse.y : 0,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
