// One frame of touch input. Capture tools can supply a scripted frame instead.
export class Input {
  constructor(el) {
    this.el = el;
    this.sensitivity = 0.0022;
    this.override = null;
  }

  read(dt) {
    if (this.override) return this.override(dt);
    const frame = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      sprint: false,
      jump: false,
      jumpHeld: false,
      dash: false,
      cast: false,
      duel: null,
    };
    this.touch?.apply(frame);
    return frame;
  }
}
