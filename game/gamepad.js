export const buttons = Object.freeze({
  cross:0, circle:1, square:2, triangle:3, l1:4, r1:5, l2:6, r2:7,
  share:8, options:9, up:12, down:13, left:14, right:15
});

const axis = (value, threshold) => Math.abs(value) >= threshold ? Math.sign(value) : 0;

export class GamepadInput {
  constructor() {
    this.held = this.pressed = this.pending = 0;
    this.x = this.y = 0;
    this.direction = '';
    this.nextMove = 0;
    this.connected = false;
    this.suppressEdges = false;
  }

  poll() {
    let pad = null;
    try {
      pad = Array.from(navigator.getGamepads?.() ?? [])
        .find(candidate=>candidate?.connected && candidate.mapping==='standard');
    } catch {
      // The embedding page may disable the Gamepad API.
    }
    const id = pad ? pad.index+':'+pad.id : null;
    if (id !== this.id) {
      this.id = id;
      this.held = this.pending = 0;
      this.direction = '';
    }
    this.connected = Boolean(pad);
    const previous = this.held;
    this.held = 0;
    if (pad) {
      for (let i=0; i<16; i++) {
        const button = pad.buttons[i];
        const threshold = previous & (1 << i) ? .35 : .55;
        if (button?.pressed || button?.value >= threshold) this.held |= 1 << i;
      }
    }
    this.pressed = this.suppressEdges ? 0 : this.held & ~previous;
    this.suppressEdges = false;
    this.x = axis(pad?.axes[0],.31);
    this.y = axis(pad?.axes[1],.46);
  }

  down(button) {
    return Boolean(this.held & (1 << button));
  }

  hit(button) {
    return Boolean(this.pressed & (1 << button));
  }

  enqueueCombat() {
    this.pending |= this.pressed;
  }

  clear() {
    this.pending = 0;
  }

  blur() {
    this.clear();
    this.suppressEdges = true;
  }

  combat() {
    const tap = button => Boolean(this.pending & (1 << button));
    const move = Number(this.down(buttons.right))-Number(this.down(buttons.left)) || this.x;
    const aim = Number(this.down(buttons.up))-Number(this.down(buttons.down)) || -this.y;
    const result = {
      move, aim, drop:aim < 0,
      block:this.down(buttons.l1), parry:tap(buttons.l2),
      jump:tap(buttons.cross), jumpHeld:this.down(buttons.cross),
      light:tap(buttons.r1), heavy:tap(buttons.r2),
      dash:tap(buttons.circle), heal:tap(buttons.square)
    };
    this.clear();
    return result;
  }

  menuDirection(now) {
    const x = Number(this.down(buttons.right))-Number(this.down(buttons.left)) || this.x;
    const y = Number(this.down(buttons.down))-Number(this.down(buttons.up)) || this.y;
    const direction = y < 0 ? 'up' : y > 0 ? 'down' : x < 0 ? 'left' : x > 0 ? 'right' : '';
    if (!direction) {
      this.direction = '';
      return '';
    }
    if (direction === this.direction && now < this.nextMove) return '';
    this.nextMove = now + (this.direction === direction ? 125 : 320);
    this.direction = direction;
    return direction;
  }
}
