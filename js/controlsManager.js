class ControlsManager {
  constructor() {
    this.storageKey = 'ringRumble_controls_v1';
    this.defaults = {
      keys: {
        p1: { left: 'KeyA', right: 'KeyD', punch: 'KeyZ', kick: 'KeyS', block: 'KeyX' },
        p2: { left: 'ArrowLeft', right: 'ArrowRight', punch: 'KeyK', kick: 'KeyL', block: 'KeyJ' }
      },
      // Normalized coordinates (0..1 of 1280x720) and radius in 1280x720 space
      touch: {
        joystick: { x: 140 / 1280, y: 575 / 720, radius: 72 },
        punch:    { x: 1025 / 1280, y: 595 / 720, radius: 44 },
        kick:     { x: 1150 / 1280, y: 510 / 720, radius: 44 },
        block:    { x: 1150 / 1280, y: 630 / 720, radius: 44 }
      }
    };
    this.settings = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return this._cloneDefaults();
      const parsed = JSON.parse(raw);
      return {
        keys: {
          p1: { ...this.defaults.keys.p1, ...(parsed.keys && parsed.keys.p1) },
          p2: { ...this.defaults.keys.p2, ...(parsed.keys && parsed.keys.p2) }
        },
        touch: {
          joystick: { ...this.defaults.touch.joystick, ...(parsed.touch && parsed.touch.joystick) },
          punch:    { ...this.defaults.touch.punch, ...(parsed.touch && parsed.touch.punch) },
          kick:     { ...this.defaults.touch.kick, ...(parsed.touch && parsed.touch.kick) },
          block:    { ...this.defaults.touch.block, ...(parsed.touch && parsed.touch.block) }
        }
      };
    } catch (e) {
      return this._cloneDefaults();
    }
  }

  save() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.settings));
    } catch (e) {
      // Ignore storage errors
    }
  }

  reset() {
    this.settings = this._cloneDefaults();
    this.save();
  }

  _cloneDefaults() {
    return JSON.parse(JSON.stringify(this.defaults));
  }

  isKeyUsed(code, excludePlayer, excludeAction) {
    for (const player of ['p1', 'p2']) {
      for (const action of ['left', 'right', 'punch', 'kick', 'block']) {
        if (player === excludePlayer && action === excludeAction) continue;
        if (this.settings.keys[player][action] === code) return true;
      }
    }
    return false;
  }

  setKey(player, action, code) {
    if (this.isKeyUsed(code, player, action)) {
      return { ok: false, error: `"${this.formatKeyCode(code)}" is already bound to another action.` };
    }
    this.settings.keys[player][action] = code;
    this.save();
    return { ok: true };
  }

  formatKeyCode(code) {
    if (!code) return '---';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code === 'ArrowLeft') return 'Left';
    if (code === 'ArrowRight') return 'Right';
    if (code === 'ArrowUp') return 'Up';
    if (code === 'ArrowDown') return 'Down';
    if (code === 'Space') return 'Space';
    return code;
  }

  // Convert KeyboardEvent.code to Phaser KeyCode
  toPhaserKeyCode(code) {
    const KC = Phaser.Input.Keyboard.KeyCodes;
    if (code.startsWith('Key')) {
      const ch = code.slice(3);
      if (KC[ch] !== undefined) return KC[ch];
    }
    if (code.startsWith('Digit')) {
      const d = code.slice(5);
      const map = { '0': KC.ZERO, '1': KC.ONE, '2': KC.TWO, '3': KC.THREE, '4': KC.FOUR, '5': KC.FIVE, '6': KC.SIX, '7': KC.SEVEN, '8': KC.EIGHT, '9': KC.NINE };
      if (map[d] !== undefined) return map[d];
    }
    const special = {
      ArrowLeft: KC.LEFT,
      ArrowRight: KC.RIGHT,
      ArrowUp: KC.UP,
      ArrowDown: KC.DOWN,
      Space: KC.SPACE,
      ShiftLeft: KC.SHIFT,
      ShiftRight: KC.SHIFT,
      ControlLeft: KC.CTRL,
      ControlRight: KC.CTRL,
      Enter: KC.ENTER,
      Tab: KC.TAB,
      Comma: KC.COMMA,
      Period: KC.PERIOD,
      Slash: KC.FORWARD_SLASH,
      Semicolon: KC.SEMICOLON,
      Quote: KC.QUOTES,
      BracketLeft: KC.OPEN_BRACKET,
      BracketRight: KC.CLOSED_BRACKET
    };
    return special[code] !== undefined ? special[code] : KC.A;
  }

  setTouchControl(name, xNorm, yNorm, radius) {
    const r = Math.max(28, Math.min(110, radius));
    const minX = (r + 12) / 1280;
    const maxX = 1 - minX;
    const minY = (r + 12) / 720;
    const maxY = 1 - minY;
    this.settings.touch[name] = {
      x: Math.max(minX, Math.min(maxX, xNorm)),
      y: Math.max(minY, Math.min(maxY, yNorm)),
      radius: r
    };
    this.save();
  }
}

window.controlsManager = new ControlsManager();
