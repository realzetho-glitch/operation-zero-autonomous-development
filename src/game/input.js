// ---------------------------------------------------------------------------
// Unified input: keyboard + mouse (pointer lock) + tablet touch controls
// ---------------------------------------------------------------------------
export class Input {
  constructor(game) {
    this.game = game;
    this.canvas = game.canvas;
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.firing = false;
    this.fireEdge = false;
    this.ads = false;
    this.mouseAds = false;
    this.touchAds = false;
    this.sprint = false;
    this.touchSprint = false;
    this.enabled = false;
    this.locked = false;
    this.touchDetected = false;
    this.usedTouch = false;

    this.touch = {
      joyId: null, joyOX: 0, joyOY: 0, joyX: 0, joyY: 0, joyR: 56,
      lookId: null, lookLX: 0, lookLY: 0, fireId: null,
    };
    this.actions = { jump: false, reload: false, camera: false, pause: false, weapon: 0, next: false, prev: false, primary: false, secondary: false };

    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch();
    // Detect coarse-pointer devices for auto touch UI
    try {
      this.touchDetected = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    } catch { this.touchDetected = false; }
  }

  // ------------------------------------------------------------------ keyboard
  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
        if (this.enabled) e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(code);
      if (!this.enabled) return;
      if (code === 'Space') this.actions.jump = true;
      else if (code === 'KeyR') this.actions.reload = true;
      else if (code === 'KeyV') this.actions.camera = true;
      else if (code === 'Escape' || code === 'KeyP') this.actions.pause = true;
      else if (code === 'Digit1') this.actions.weapon = 1;
      else if (code === 'Digit2') this.actions.weapon = 2;
      else if (code === 'Digit3') this.actions.weapon = 3;
      else if (code === 'KeyQ') this.actions.next = true;
      else if (code === 'KeyE') this.actions.prev = true;
      else if (code === 'Tab') this.actions.primary = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Escape' || e.code === 'KeyP') {
        // Esc also exits pointer lock; handled by pointerlockchange
      }
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.firing = false; this.mouseAds = false; });
  }

  // ------------------------------------------------------------------ mouse
  _bindMouse() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) {
        this.firing = true;
        this.fireEdge = true;
        if (!this.locked && !this.usedTouch) this.requestLock();
      } else if (e.button === 2) {
        this.mouseAds = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.firing = false;
      else if (e.button === 2) this.mouseAds = false;
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) {
        const mx = e.movementX || 0, my = e.movementY || 0;
        // clamp occasional pointer-lock spikes
        this.look.x += Math.max(-180, Math.min(180, mx));
        this.look.y += Math.max(-180, Math.min(180, my));
      }
    });
    window.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      if (Math.abs(e.deltaY) < 4) return;
      if (e.deltaY > 0) this.actions.next = true;
      else this.actions.prev = true;
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (was && !this.locked && this.enabled && !this.usedTouch) {
        // Esc released the pointer -> open the pause menu
        this.firing = false;
        this.mouseAds = false;
        this.game.pause(true);
      }
    });
    document.addEventListener('pointerlockerror', () => { this.locked = false; });
  }

  requestLock() {
    try {
      if (this.usedTouch || !this.canvas.requestPointerLock) return;
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* pointer lock unavailable (headless / iframe) */ }
  }

  releaseLock() {
    try {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } catch { /* ignore */ }
  }

  // ------------------------------------------------------------------ touch
  _bindTouch() {
    const $ = (id) => document.getElementById(id);
    const joyZone = $('joy-zone');
    const joyBase = $('joy-base');
    const joyKnob = $('joy-knob');
    const lookZone = $('touch-look');

    const onPointerDown = (el, fn) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        fn(e);
      });
    };

    // Virtual joystick (floating: appears where the thumb lands inside the zone)
    if (joyZone) {
      joyZone.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled || this.touch.joyId !== null) return;
        e.preventDefault();
        this.touch.joyId = e.pointerId;
        const rect = joyZone.getBoundingClientRect();
        // anchor near initial thumb position but keep base fully on screen
        const ox = e.clientX - rect.left, oy = e.clientY - rect.top;
        this.touch.joyOX = ox; this.touch.joyOY = oy;
        this.touch.joyX = e.clientX; this.touch.joyY = e.clientY;
        if (joyBase) {
          joyBase.style.left = `${ox}px`;
          joyBase.style.top = `${oy}px`;
          joyBase.classList.add('active');
        }
        if (joyKnob) { joyKnob.style.transform = 'translate(-50%, -50%)'; }
        try { joyZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      });
      joyZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.touch.joyId) return;
        e.preventDefault();
        this.updateJoystick(e.clientX, e.clientY);
      });
      const endJoy = (e) => {
        if (e.pointerId !== this.touch.joyId) return;
        this.touch.joyId = null;
        this.move.x = 0; this.move.y = 0;
        if (joyBase) joyBase.classList.remove('active');
        if (joyKnob) { joyKnob.style.transform = 'translate(-50%, -50%)'; }
      };
      joyZone.addEventListener('pointerup', endJoy);
      joyZone.addEventListener('pointercancel', endJoy);
    }

    // Right-side drag to look
    if (lookZone) {
      lookZone.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled || this.touch.lookId !== null) return;
        e.preventDefault();
        this.touch.lookId = e.pointerId;
        this.touch.lookLX = e.clientX; this.touch.lookLY = e.clientY;
        try { lookZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      });
      lookZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.touch.lookId) return;
        e.preventDefault();
        const dx = e.clientX - this.touch.lookLX, dy = e.clientY - this.touch.lookLY;
        this.touch.lookLX = e.clientX; this.touch.lookLY = e.clientY;
        this.look.x += dx * 1.65;
        this.look.y += dy * 1.65;
      });
      const endLook = (e) => {
        if (e.pointerId === this.touch.lookId) this.touch.lookId = null;
      };
      lookZone.addEventListener('pointerup', endLook);
      lookZone.addEventListener('pointercancel', endLook);
    }

    // Fire button: hold to auto-fire, press edge for semi-auto
    const fireBtn = $('btn-fire');
    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.touch.fireId = e.pointerId;
        this.firing = true;
        this.fireEdge = true;
        fireBtn.classList.add('pressed');
      });
      const endFire = (e) => {
        if (e.pointerId !== this.touch.fireId && e.type !== 'pointercancel') return;
        this.touch.fireId = null;
        this.firing = false;
        fireBtn.classList.remove('pressed');
      };
      fireBtn.addEventListener('pointerup', endFire);
      fireBtn.addEventListener('pointercancel', endFire);
      fireBtn.addEventListener('pointerleave', (e) => { if (e.buttons === 0) endFire(e); });
    }

    // ADS toggle
    const adsBtn = $('btn-ads');
    if (adsBtn) {
      adsBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.touchAds = !this.touchAds;
        adsBtn.classList.toggle('active', this.touchAds);
        if (this.game.audio) this.game.audio.uiClick();
      });
    }
    // Reload
    const reloadBtn = $('btn-reload');
    if (reloadBtn) {
      reloadBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.actions.reload = true;
      });
    }
    // Jump
    const jumpBtn = $('btn-jump');
    if (jumpBtn) {
      jumpBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.actions.jump = true;
      });
    }
    // Sprint toggle
    const sprintBtn = $('btn-sprint');
    if (sprintBtn) {
      sprintBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.touchSprint = !this.touchSprint;
        sprintBtn.classList.toggle('active', this.touchSprint);
      });
    }
    // Camera toggle
    const camBtn = $('btn-camera');
    if (camBtn) {
      camBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.actions.camera = true;
      });
    }
    // Cycle weapons (touch button next to CAM)
    const swapBtn = $('btn-swap');
    if (swapBtn) {
      swapBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.actions.next = true;
      });
    }
    // Weapon switch buttons
    for (const id of ['btn-w1', 'btn-w2', 'btn-w3']) {
      const el = $(id);
      if (!el) continue;
      el.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.actions.weapon = Number(id.slice(-1));
      });
    }
    // Pause
    const pauseBtn = $('btn-touch-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('pointerdown', (e) => {
        this.markTouch();
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        this.actions.pause = true;
      });
    }
    // Stop synthetic mouse events on touch layer from firing the weapon
    const layer = $('touch-layer');
    if (layer) {
      layer.addEventListener('mousedown', (e) => { if (this.usedTouch) e.stopPropagation(); }, true);
      layer.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  markTouch() {
    this.usedTouch = true;
    document.body.classList.add('touch-used');
  }

  updateJoystick(cx, cy) {
    const dx = cx - this.touch.joyX, dy = cy - this.touch.joyY;
    const R = this.touch.joyR;
    const len = Math.hypot(dx, dy);
    const k = len > R ? R / len : 1;
    const kx = dx * k, ky = dy * k;
    const knob = document.getElementById('joy-knob');
    if (knob) knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    // dead zone
    const mag = Math.hypot(kx, ky);
    if (mag < 6) { this.move.x = 0; this.move.y = 0; return; }
    this.move.x = kx / R;
    this.move.y = -ky / R; // up = forward
  }

  // ------------------------------------------------------------------ per-frame
  /** Called once per frame by Game. Updates keyboard movement vector and
   *  returns the action snapshot. Look deltas are accumulated until consumed. */
  sample() {
    if (this.touch.joyId !== null) {
      // touch move already set
    } else {
      let x = 0, y = 0;
      const k = this.keys;
      if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.move.x = x;
      this.move.y = y;
    }
    this.sprint = this.touch.joyId !== null ? (this.touchSprint || Math.hypot(this.move.x, this.move.y) > 0.92) : this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.ads = this.mouseAds || this.touchAds;
  }

  consumeLook() {
    const x = this.look.x, y = this.look.y;
    this.look.x = 0; this.look.y = 0;
    return { x, y };
  }

  consumeActions() {
    const a = { ...this.actions };
    this.actions.jump = false; this.actions.reload = false; this.actions.camera = false;
    this.actions.pause = false; this.actions.weapon = 0; this.actions.next = false; this.actions.prev = false;
    this.actions.primary = false; this.actions.secondary = false;
    return a;
  }

  consumeFireEdge() {
    const e = this.fireEdge;
    this.fireEdge = false;
    return e;
  }

  resetState() {
    this.keys.clear();
    this.firing = false;
    this.fireEdge = false;
    this.mouseAds = false;
    this.touchAds = false;
    this.touchSprint = false;
    this.move.x = 0; this.move.y = 0;
    this.look.x = 0; this.look.y = 0;
    this.touch.joyId = null; this.touch.lookId = null; this.touch.fireId = null;
    for (const k of Object.keys(this.actions)) this.actions[k] = typeof this.actions[k] === 'number' ? 0 : false;
    const ids = ['btn-ads', 'btn-sprint'];
    for (const id of ids) document.getElementById(id)?.classList.remove('active');
  }
}
