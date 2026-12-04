/* ============================================================
   AquaRush — Input
   Swipe gestures only (per spec), scaled by sensitivity setting.
   Keyboard fallback (arrows/WASD) for desktop testing.
   Emits: 'left', 'right', 'up', 'down' via callback.
   ============================================================ */

import { CONFIG } from '../core/config.js';

export class Input {
  constructor(el, onAction) {
    this.el = el;
    this.onAction = onAction;
    this.sensitivity = 5; // 1..10
    this._sx = 0;
    this._sy = 0;
    this._active = false;
    this._moved = false;
    this._keydown = this._keydown.bind(this);

    el.addEventListener('touchstart', this._start.bind(this), { passive: false });
    el.addEventListener('touchmove', this._move.bind(this), { passive: false });
    el.addEventListener('touchend', this._end.bind(this), { passive: false });
    // mouse fallback for browser dev
    el.addEventListener('mousedown', this._startM.bind(this));
    el.addEventListener('mousemove', this._moveM.bind(this));
    el.addEventListener('mouseup', this._endM.bind(this));
    window.addEventListener('keydown', this._keydown);
  }

  setSensitivity(v) { this.sensitivity = Math.max(1, Math.min(10, v)); }

  _threshold() {
    // higher sensitivity -> lower threshold -> easier swipes
    return Math.max(10, CONFIG.SWIPE_MIN_PX * (1.9 - this.sensitivity * 0.16));
  }

  _start(e) {
    if (e.touches.length !== 1) return;
    e.preventDefault();
    this._sx = e.touches[0].clientX;
    this._sy = e.touches[0].clientY;
    this._active = true;
    this._moved = false;
  }

  _move(e) {
    if (!this._active || this._moved) return;
    e.preventDefault();
    const dx = e.touches[0].clientX - this._sx;
    const dy = e.touches[0].clientY - this._sy;
    const th = this._threshold();
    if (Math.abs(dx) < th && Math.abs(dy) < th) return;
    this._moved = true; // one action per touch
    if (Math.abs(dx) > Math.abs(dy)) this.onAction(dx > 0 ? 'right' : 'left');
    else this.onAction(dy > 0 ? 'down' : 'up');
  }

  _end(e) {
    if (e && e.preventDefault && this._active) e.preventDefault();
    this._active = false;
    this._moved = false;
  }

  // mouse variants (browser dev only)
  _startM(e) { this._sx = e.clientX; this._sy = e.clientY; this._active = true; this._moved = false; }
  _moveM(e) {
    if (!this._active || this._moved) return;
    const dx = e.clientX - this._sx;
    const dy = e.clientY - this._sy;
    const th = this._threshold();
    if (Math.abs(dx) < th && Math.abs(dy) < th) return;
    this._moved = true;
    if (Math.abs(dx) > Math.abs(dy)) this.onAction(dx > 0 ? 'right' : 'left');
    else this.onAction(dy > 0 ? 'down' : 'up');
  }
  _endM() { this._active = false; this._moved = false; }

  _keydown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    switch (e.key) {
      case 'ArrowLeft': case 'a': case 'A': this.onAction('left'); break;
      case 'ArrowRight': case 'd': case 'D': this.onAction('right'); break;
      case 'ArrowUp': case 'w': case 'W': this.onAction('up'); break;
      case 'ArrowDown': case 's': case 'S': this.onAction('down'); break;
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._keydown);
  }
}
