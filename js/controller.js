// GOGO GUNSHOT — Smartphone Two-Handed Gyro Gun & Muzzle-Lift Trigger Controller
// 1) Hold smartphone lengthwise with two hands like a gun (Top edge +Y_device = MUZZLE pointing toward PC monitor)
// 2) Horizontal Rotation: 3D Muzzle Forward Vector horizontal azimuth (100% invariant to hand barrel roll!)
// 3) Fire Gesture ("총구를 드는 시늉"): Rapid upward muzzle elevation lift triggers crisp gunshot + 170ms horizontal aim stabilization!
// 4) Upper Screen Zone ("스마트폰 상단부분"): Left/Right or Top/Bottom ergonomic thumb pads for Forward & Backward movement!

function wrapAngleDeg(deg) {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/**
 * Computes exact 3D Muzzle Forward Vector (+Y_device) in Earth coordinates from W3C (alpha, beta, gamma):
 *   m_earth = R_z(alpha) * R_x(beta) * R_y(gamma) * [0, 1, 0]^T
 *           = [ -sin(alpha)*cos(beta),  cos(alpha)*cos(beta),  sin(beta) ]^T
 *
 * Properties:
 *   - Roll around the gun barrel (gamma) cancels out 100%!
 *   - Horizontal azimuth of muzzle (turning clockwise/RIGHT = positive degrees):
 *       headingDeg = atan2(-sin(alpha)*cos(beta), cos(alpha)*cos(beta)) * 180/PI
 *   - Muzzle elevation above horizon (lifting muzzle UP = positive degrees):
 *       elevationDeg = beta
 */
export function computeGunGyroAxes(alphaDeg, betaDeg) {
  const a = (alphaDeg || 0) * (Math.PI / 180);
  const b = (betaDeg || 0) * (Math.PI / 180);

  const cosB = Math.cos(b);
  const mx = -Math.sin(a) * cosB;
  const my = Math.cos(a) * cosB;

  // Clockwise (turning muzzle RIGHT) -> positive headingDeg
  const headingDeg = Math.atan2(mx, my) * (180 / Math.PI);
  // Lifting top edge of phone UPWARD -> positive elevationDeg
  const elevationDeg = betaDeg || 0;

  return { headingDeg, elevationDeg };
}

export class GunGyroController {
  constructor(network) {
    this.network = network;
    this.active = false;
    this.gyroEnabled = false;
    this.hasFirstSample = false;

    // Calibration & Raw Angles
    this.zeroHeading = 0;
    this.rawHeading = 0;
    this.rawElevation = 12;

    // Smoothed Horizontal Yaw Output (degrees, + = right, - = left)
    this.yawDeg = 0;
    this.smoothedYawDeg = 0;
    this.calSeq = 0;

    // Muzzle-Lift Fire Gesture Detector ("총구를 드는 시늉")
    this.baselineElev = 12;
    this.prevElev = 12;
    this.prevSampleTime = 0;
    this.smoothedPitchVel = 0;
    this.triggerArmed = true;
    this.peakElevDuringShot = 12;
    this.lastGestureFireAt = 0;
    this.aimStabilizeUntil = 0; // Freezes horizontal tremor for 170ms during upward muzzle flick!
    this.fireSeq = 0;

    // Upper Thumb Movement Buttons & Backup Trigger
    this.forwardBtn = false;
    this.backwardBtn = false;
    this.fireBtnHeld = false;
    this.layoutStacked = false;
    this.swappedFB = false;

    // User-Tunable Sensitivities
    this.yawSensitivity = 1.10;   // 0.5x ~ 2.0x
    this.liftSensitivity = 1.15;  // 0.6x ~ 1.8x
    this.deadzoneDeg = 1.8;       // Absorbs micro tremor when aiming dead-center
    this.inverted = false;
    this.hapticsEnabled = true;

    this.draggingGun = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.wakeLock = null;
    this.lastVibeAt = 0;

    this._onDeviceOrientation = this._handleDeviceOrientation.bind(this);
    this._txTimer = null;
    this._pingTimer = null;
  }

  initUI() {
    this._bindHoldPad('btn-ctrl-forward', 'forwardBtn', 10);
    this._bindHoldPad('btn-ctrl-backward', 'backwardBtn', 12);

    // Auxiliary Touch Fire Button
    const btnFire = document.getElementById('btn-ctrl-fire');
    if (btnFire) {
      const pointers = new Set();
      const down = ev => {
        ev.preventDefault();
        pointers.add(ev.pointerId);
        try { btnFire.setPointerCapture(ev.pointerId); } catch {}
        this.fireBtnHeld = true;
        btnFire.classList.add('pressed');
        this.triggerGestureShot('TOUCH FIRE!');
      };
      const up = ev => {
        ev.preventDefault();
        pointers.delete(ev.pointerId);
        if (pointers.size === 0) {
          this.fireBtnHeld = false;
          btnFire.classList.remove('pressed');
          this.sendImmediate();
        }
      };
      btnFire.addEventListener('pointerdown', down, { passive: false });
      btnFire.addEventListener('pointerup', up, { passive: false });
      btnFire.addEventListener('pointercancel', up, { passive: false });
      btnFire.addEventListener('lostpointercapture', up);
    }

    const btnReload = document.getElementById('btn-ctrl-reload');
    if (btnReload) {
      btnReload.addEventListener('click', () => {
        this.vibrate([18, 30, 18]);
        this.sendImmediate('reload');
      });
    }

    const btnWeapon = document.getElementById('btn-ctrl-weapon');
    if (btnWeapon) {
      btnWeapon.addEventListener('click', () => {
        this.vibrate(20);
        this.sendImmediate('weapon');
      });
    }

    // Upper Screen Thumb Layout Toggle (Left/Right Thumbs <-> Top/Bottom Stacked in Upper Zone)
    const btnLayout = document.getElementById('btn-ctrl-layout');
    if (btnLayout) {
      btnLayout.addEventListener('click', () => {
        this.layoutStacked = !this.layoutStacked;
        this._applyThumbGridLayout();
        btnLayout.textContent = this.layoutStacked ? '상/하 배치' : '좌/우 엄지';
        this.vibrate(14);
      });
    }

    const btnSwapFB = document.getElementById('btn-ctrl-swap-fb');
    if (btnSwapFB) {
      btnSwapFB.addEventListener('click', () => {
        this.swappedFB = !this.swappedFB;
        this._applyThumbGridLayout();
        this.vibrate(14);
      });
    }

    const btnGyro = document.getElementById('btn-enable-gyro');
    if (btnGyro) btnGyro.addEventListener('click', () => this.enableGyroscope(false));

    const btnCal = document.getElementById('btn-calibrate-gyro');
    if (btnCal) {
      btnCal.addEventListener('click', () => {
        this.calibrateZero();
        this.vibrate(24);
      });
    }

    const btnInv = document.getElementById('btn-invert-gyro');
    if (btnInv) {
      btnInv.addEventListener('click', () => {
        this.inverted = !this.inverted;
        btnInv.classList.toggle('bg-cyan-500/30', this.inverted);
        btnInv.classList.toggle('border-cyan-400', this.inverted);
        btnInv.classList.toggle('text-cyan-200', this.inverted);
        this.vibrate(14);
      });
    }

    const yawSlider = document.getElementById('gyro-sensitivity');
    if (yawSlider) {
      yawSlider.value = String(this.yawSensitivity);
      const valEl = document.getElementById('gyro-sens-val');
      if (valEl) valEl.textContent = this.yawSensitivity.toFixed(1) + 'x';
      yawSlider.addEventListener('input', e => {
        this.yawSensitivity = parseFloat(e.target.value) || 1.1;
        if (valEl) valEl.textContent = this.yawSensitivity.toFixed(1) + 'x';
      });
    }

    const liftSlider = document.getElementById('lift-sensitivity');
    if (liftSlider) {
      liftSlider.value = String(this.liftSensitivity);
      const valEl = document.getElementById('lift-sens-val');
      if (valEl) valEl.textContent = this.liftSensitivity.toFixed(1) + 'x';
      liftSlider.addEventListener('input', e => {
        this.liftSensitivity = parseFloat(e.target.value) || 1.15;
        if (valEl) valEl.textContent = this.liftSensitivity.toFixed(1) + 'x';
      });
    }

    const btnConn = document.getElementById('btn-ctrl-connect');
    if (btnConn) {
      btnConn.addEventListener('click', () => {
        const inp = document.getElementById('ctrl-room-input');
        if (inp) this.connectToRoom(inp.value);
      });
    }

    // Center Tactical Gun Barrel SVG Touch Fallback:
    // Drag Left/Right = Horizontal Muzzle Rotation; Flick Up / Tap = Muzzle-Lift Gunshot!
    const gunZone = document.getElementById('ctrl-gun-zone');
    if (gunZone) {
      let flickFired = false;
      gunZone.addEventListener('pointerdown', ev => {
        this.draggingGun = true;
        flickFired = false;
        this.dragStartX = ev.clientX;
        this.dragStartY = ev.clientY;
        try { gunZone.setPointerCapture(ev.pointerId); } catch {}
      });

      gunZone.addEventListener('pointermove', ev => {
        if (!this.draggingGun) return;
        const dx = ev.clientX - this.dragStartX;
        const dy = this.dragStartY - ev.clientY; // positive = swipe UP (lifting muzzle!)

        if (!this.gyroEnabled) {
          this.smoothedYawDeg = Math.max(-55, Math.min(55, (dx / 110) * 42 * this.yawSensitivity));
          this.updateGunAimUI();
        }

        const liftRatio = Math.max(0, Math.min(1, dy / 48));
        this.updateLiftGaugeUI(liftRatio);

        if (!flickFired && dy > 34) {
          flickFired = true;
          this.triggerGestureShot('SWIPE LIFT FIRE!');
        }
      });

      const endDrag = () => {
        if (!this.draggingGun) return;
        this.draggingGun = false;
        if (!this.gyroEnabled) {
          this.updateLiftGaugeUI(0.1);
        }
      };
      gunZone.addEventListener('pointerup', endDrag);
      gunZone.addEventListener('pointercancel', endDrag);
    }

    // Activate iOS gyro permission & Portrait lock automatically on first touch anywhere in controller view
    const cvEl = document.getElementById('controller-view');
    if (cvEl) {
      cvEl.addEventListener(
        'pointerdown',
        () => {
          if (!this.active) return;
          if (!this.gyroEnabled) {
            this.enableGyroscope(false);
          }
          this._tryLockPortrait();
        },
        { passive: true }
      );
    }

    document.addEventListener('visibilitychange', () => {
      if (this.active && document.visibilityState === 'visible') {
        this._requestWakeLock();
      }
    });

    // 50Hz Smooth Telemetry & Control Packet Transmission
    this._txTimer = setInterval(() => {
      if (!this.active) return;
      this.network.sendControlPacket({
        yawDeg: this.smoothedYawDeg,
        forward: this.forwardBtn ? 1 : 0,
        backward: this.backwardBtn ? 1 : 0,
        fireSeq: this.fireSeq,
        fireHeld: this.fireBtnHeld,
        calSeq: this.calSeq
      });
    }, 20);

    this._pingTimer = setInterval(() => {
      if (!this.active) return;
      this.network.sendPing();
    }, 2000);
  }

  _applyThumbGridLayout() {
    const grid = document.getElementById('ctrl-thumb-grid');
    const btnBack = document.getElementById('btn-ctrl-backward');
    const btnFwd = document.getElementById('btn-ctrl-forward');
    if (!grid || !btnBack || !btnFwd) return;

    if (this.layoutStacked) {
      grid.className = 'grid grid-cols-1 gap-2 h-36 sm:h-40';
      // In stacked upper layout, Forward naturally goes on top (closer to muzzle) unless swapped!
      if (this.swappedFB) {
        grid.append(btnBack, btnFwd);
      } else {
        grid.append(btnFwd, btnBack);
      }
    } else {
      grid.className = 'grid grid-cols-2 gap-2.5 h-32 sm:h-36';
      if (this.swappedFB) {
        grid.append(btnFwd, btnBack);
      } else {
        grid.append(btnBack, btnFwd);
      }
    }
  }

  _bindHoldPad(elId, field, vibeMs) {
    const el = document.getElementById(elId);
    if (!el) return;
    const activePointers = new Set();

    const down = ev => {
      ev.preventDefault();
      activePointers.add(ev.pointerId);
      try { el.setPointerCapture(ev.pointerId); } catch {}
      if (!this[field]) {
        this[field] = true;
        el.classList.add('pressed');
        this.vibrate(vibeMs);
        this.sendImmediate();
      }
    };

    const up = ev => {
      ev.preventDefault();
      activePointers.delete(ev.pointerId);
      if (activePointers.size === 0 && this[field]) {
        this[field] = false;
        el.classList.remove('pressed');
        this.sendImmediate();
      }
    };

    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointerup', up, { passive: false });
    el.addEventListener('pointercancel', up, { passive: false });
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', ev => ev.preventDefault());
  }

  triggerGestureShot(bannerLabel = 'BANG! 총구 격발!') {
    const now = performance.now();
    if (now - this.lastGestureFireAt < 115) return;
    this.lastGestureFireAt = now;
    this.fireSeq++;

    // Visual Muzzle Flash on Smartphone Top Edge & Tactical SVG Gun Recoil!
    const muzzleBar = document.getElementById('ctrl-muzzle-bar');
    const gunSvg = document.getElementById('ctrl-gun-svg');
    const svgFlash = document.getElementById('ctrl-svg-flash');
    const btnFire = document.getElementById('btn-ctrl-fire');

    if (muzzleBar) muzzleBar.classList.add('flash');
    if (gunSvg) gunSvg.classList.add('recoil');
    if (svgFlash) svgFlash.setAttribute('opacity', '1');
    if (btnFire) btnFire.classList.add('firing');

    this.updateLiftGaugeUI(1.0, bannerLabel);
    this.vibrate([36, 18, 22]);
    this.sendImmediate();

    setTimeout(() => {
      if (muzzleBar) muzzleBar.classList.remove('flash');
      if (gunSvg) gunSvg.classList.remove('recoil');
      if (svgFlash) svgFlash.setAttribute('opacity', '0');
      if (btnFire) btnFire.classList.remove('firing');
    }, 95);
  }

  sendImmediate(action = null) {
    if (!this.active) return;
    this.network.sendControlPacket({
      yawDeg: this.smoothedYawDeg,
      forward: this.forwardBtn ? 1 : 0,
      backward: this.backwardBtn ? 1 : 0,
      fireSeq: this.fireSeq,
      fireHeld: this.fireBtnHeld,
      calSeq: this.calSeq,
      action
    });
  }

  activate(roomCode) {
    this.active = true;
    this.connectToRoom(roomCode);
    this._requestWakeLock();
    this._tryLockPortrait();
    this.enableGyroscope(true);
  }

  deactivate() {
    this.active = false;
    this.forwardBtn = false;
    this.backwardBtn = false;
    this.fireBtnHeld = false;
    try {
      if (screen.orientation && screen.orientation.unlock) {
        screen.orientation.unlock();
      }
    } catch {}
    this.network.disconnectController();
    this._releaseWakeLock();
  }

  connectToRoom(roomCode) {
    const clean = (roomCode || '').trim().toUpperCase();
    if (!clean) return;
    const badge = document.getElementById('ctrl-room-badge');
    const inp = document.getElementById('ctrl-room-input');
    if (badge) badge.textContent = clean;
    if (inp) inp.value = clean;
    this.network.connectController(clean);
  }

  calibrateZero() {
    this.zeroHeading = this.rawHeading;
    this.baselineElev = this.rawElevation;
    this.prevElev = this.rawElevation;
    this.triggerArmed = true;
    this.yawDeg = 0;
    this.smoothedYawDeg = 0;
    this.calSeq++;
    this.updateGunAimUI();
    this.sendImmediate();
    const hint = document.getElementById('ctrl-hint');
    if (hint) {
      hint.textContent = '정면 총구 영점 완료! 좌우로 겨누어 회전하고 총구를 위로 들어 발사하세요.';
    }
  }

  async enableGyroscope(isAutoAttempt = false) {
    if (this.gyroEnabled) return;
    const lbl = document.getElementById('gyro-btn-label');
    const btn = document.getElementById('btn-enable-gyro');
    const hint = document.getElementById('ctrl-hint');

    const activateSensor = () => {
      if (this.gyroEnabled) return;
      this.gyroEnabled = true;
      this.hasFirstSample = false;
      window.removeEventListener('deviceorientation', this._onDeviceOrientation, true);
      window.addEventListener('deviceorientation', this._onDeviceOrientation, true);
      if (lbl) lbl.textContent = '자이로 총기 작동 중 ✓';
      if (btn) {
        btn.classList.remove('bg-amber-500', 'hover:bg-amber-400');
        btn.classList.add('bg-teal-400', 'hover:bg-teal-300', 'text-slate-950');
      }
      if (hint) {
        hint.textContent = '총구 좌우 조준: 수평 회전 · 총구 위로 들기: 발사 · 상단 엄지: 앞/뒤 이동';
      }
      this.vibrate([20, 35, 20]);
      this._requestWakeLock();
    };

    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      if (isAutoAttempt) {
        if (lbl) lbl.textContent = '터치 시 자이로 총기 시작';
        if (hint) hint.textContent = 'iOS 보안 정책상 화면을 한 번만 터치하면 자이로 총기가 즉시 활성화됩니다!';
        return;
      }
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === 'granted') {
          activateSensor();
        } else if (hint) {
          hint.textContent = '자이로 권한이 거부되었습니다. 브라우저 설정 확인 또는 중앙 총열을 드래그하세요.';
        }
      } catch {
        if (hint) hint.textContent = 'HTTPS 접속 시 iOS 자이로 센서가 활성화됩니다. (중앙 터치 조준/격발 가능)';
      }
    } else if ('DeviceOrientationEvent' in window) {
      activateSensor();
    } else if (hint) {
      hint.textContent = '자이로 미지원 기기입니다. 중앙 총열을 좌우 드래그해 회전, 위로 스와이프해 발사하세요.';
    }
  }

  _handleDeviceOrientation(ev) {
    if (!this.gyroEnabled || this.draggingGun) return;
    if (ev.alpha === null && ev.beta === null) return;

    const now = performance.now();
    const { headingDeg, elevationDeg } = computeGunGyroAxes(ev.alpha, ev.beta);

    this.rawHeading = headingDeg;
    this.rawElevation = elevationDeg;

    if (!this.hasFirstSample) {
      this.hasFirstSample = true;
      this.zeroHeading = headingDeg;
      this.baselineElev = elevationDeg;
      this.prevElev = elevationDeg;
      this.prevSampleTime = now;
      return;
    }

    const dt = Math.max(0.005, Math.min(0.1, (now - this.prevSampleTime) / 1000));
    this.prevSampleTime = now;

    // =========================================================================
    // 1) MUZZLE-LIFT FIRE GESTURE DETECTION ("총구를 드는 시늉")
    // =========================================================================
    const instPitchVel = (elevationDeg - this.prevElev) / dt; // deg/s (+ = lifting muzzle UP)
    this.prevElev = elevationDeg;
    this.smoothedPitchVel += (instPitchVel - this.smoothedPitchVel) * 0.45;

    // Adaptive resting baseline: immediately tracks downward return, slowly adapts to slow posture drift
    if (elevationDeg < this.baselineElev) {
      this.baselineElev = elevationDeg;
    } else if (this.smoothedPitchVel < 16) {
      this.baselineElev += (elevationDeg - this.baselineElev) * Math.min(1, dt * 1.8);
    }

    const riseDeg = Math.max(0, elevationDeg - this.baselineElev);
    const reqRiseDeg = 6.2 / this.liftSensitivity;       // ~5.4° upward lift at default 1.15x
    const reqVelDegPerSec = 36.0 / this.liftSensitivity; // Quick upward flick rate

    // Stabilize horizontal aim for 170ms whenever an upward muzzle flick starts!
    if (this.smoothedPitchVel > reqVelDegPerSec * 0.85) {
      this.aimStabilizeUntil = Math.max(this.aimStabilizeUntil, now + 170);
    }

    if (this.triggerArmed) {
      const fastFlick = riseDeg >= reqRiseDeg && this.smoothedPitchVel >= reqVelDegPerSec;
      const highLift = riseDeg >= reqRiseDeg * 1.75; // Also fire if deliberately lifted high
      if (fastFlick || highLift) {
        this.triggerArmed = false;
        this.peakElevDuringShot = elevationDeg;
        this.triggerGestureShot('BANG! 총구 들기 격발!');
      } else {
        const gaugeNorm = Math.min(0.66, (riseDeg / reqRiseDeg) * 0.66);
        this.updateLiftGaugeUI(gaugeNorm);
      }
    } else {
      // Track highest point of the upward lift; rearm cleanly as soon as muzzle dips back down by 2.4°!
      if (elevationDeg > this.peakElevDuringShot) {
        this.peakElevDuringShot = elevationDeg;
      }
      if (elevationDeg <= this.peakElevDuringShot - 2.4 || (now - this.lastGestureFireAt > 360 && this.smoothedPitchVel < 8)) {
        this.triggerArmed = true;
        this.baselineElev = elevationDeg;
        this.updateLiftGaugeUI(0.1);
      }
    }

    // =========================================================================
    // 2) HORIZONTAL ROTATION IN MUZZLE DIRECTION ("수평회전 = 총구방향")
    // =========================================================================
    let hDelta = wrapAngleDeg(headingDeg - this.zeroHeading);
    if (this.inverted) hDelta = -hDelta;

    if (Math.abs(hDelta) <= this.deadzoneDeg) {
      hDelta = 0;
    } else {
      hDelta = Math.sign(hDelta) * (Math.abs(hDelta) - this.deadzoneDeg);
    }

    this.yawDeg = hDelta * this.yawSensitivity;

    // Apply 170ms horizontal stabilization lock during upward muzzle-lift firing gesture!
    const isStabilizing = now < this.aimStabilizeUntil;
    const filterAlpha = isStabilizing ? 0.04 : 0.34;
    const diff = wrapAngleDeg(this.yawDeg - this.smoothedYawDeg);
    this.smoothedYawDeg = wrapAngleDeg(this.smoothedYawDeg + diff * filterAlpha);

    this.updateGunAimUI();
  }

  updateGunAimUI() {
    const clampedVis = Math.max(-42, Math.min(42, this.smoothedYawDeg));
    const svg = document.getElementById('ctrl-gun-svg');
    if (svg && !svg.classList.contains('recoil')) {
      svg.style.transform = `rotate(${clampedVis * 0.72}deg)`;
    }

    const txt = document.getElementById('ctrl-yaw-text');
    if (txt) {
      const d = Math.round(this.smoothedYawDeg);
      txt.textContent = d === 0 ? '정면 0°' : `${d > 0 ? '우측 +' : '좌측 '}${d}°`;
    }

    const bar = document.getElementById('ctrl-yaw-indicator');
    if (bar) {
      const pct = 50 + (clampedVis / 42) * 44;
      bar.style.left = `calc(${pct}% - 8px)`;
    }
  }

  updateLiftGaugeUI(norm, activeFireLabel = null) {
    const bar = document.getElementById('ctrl-lift-bar');
    const txt = document.getElementById('ctrl-lift-text');
    if (bar) {
      bar.style.width = `${Math.max(8, Math.min(100, Math.round(norm * 100)))}%`;
    }
    if (txt) {
      if (activeFireLabel) {
        txt.textContent = activeFireLabel;
        txt.className = 'font-mono-race text-[11px] font-black text-amber-300';
      } else {
        txt.textContent = '총구를 위로 들어 발사!';
        txt.className = 'font-mono-race text-[11px] font-bold text-cyan-300';
      }
    }
  }

  updateTelemetry(d) {
    if (typeof d.ammo === 'number') {
      const el = document.getElementById('ctrl-ammo');
      if (el) el.textContent = String(d.ammo);
    }
    if (typeof d.hp === 'number') {
      const el = document.getElementById('ctrl-hp');
      if (el) el.textContent = String(d.hp);
    }
    if (typeof d.wave === 'number') {
      const el = document.getElementById('ctrl-wave');
      if (el) el.textContent = String(d.wave);
    }
    if (typeof d.score === 'number') {
      const el = document.getElementById('ctrl-score');
      if (el) el.textContent = d.score.toLocaleString();
    }
    if (typeof d.ping === 'number') {
      const el = document.getElementById('ctrl-ping');
      if (el) el.textContent = `${d.ping}ms`;
    }
    if (typeof d.heatPct === 'number') {
      const leds = document.querySelectorAll('#ctrl-shift-leds .shift-led');
      leds.forEach((led, i) => {
        const th = 12 + i * 14;
        led.className = 'shift-led';
        if (d.heatPct >= th) {
          led.classList.add(i < 2 ? 'on-g' : (i < 4 ? 'on-y' : 'on-r'));
        }
      });
    }
    if (d.shotFired && Array.isArray(d.haptic)) {
      this.vibrate(d.haptic, 45);
    } else if (d.damaged) {
      this.vibrate([55, 30, 65], 80);
    }
  }

  setConnectionStatus(ok, text) {
    const dot = document.getElementById('ctrl-conn-dot');
    const txt = document.getElementById('ctrl-conn-text');
    if (dot) {
      dot.className = ok
        ? 'w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] shrink-0'
        : 'w-2.5 h-2.5 rounded-full bg-amber-400 pulse-dot shrink-0';
    }
    if (txt) txt.textContent = text;
    if (ok && !this.gyroEnabled) {
      this.enableGyroscope(true);
    }
  }

  async _tryLockPortrait() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('portrait');
      }
    } catch {}
  }

  async _requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
      }
    } catch {}
  }

  async _releaseWakeLock() {
    try {
      if (this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch {}
  }

  vibrate(pattern, minGapMs = 50) {
    if (!this.hapticsEnabled || typeof navigator.vibrate !== 'function') return;
    const now = performance.now();
    if (now - this.lastVibeAt < minGapMs) return;
    this.lastVibeAt = now;
    try {
      navigator.vibrate(pattern);
    } catch {}
  }
}

/**
 * Direct On-Device Mobile Gyro Aiming (when playing the 3D FPS view directly on 1 smartphone/tablet)
 */
export class DirectMobileGunGyro {
  constructor(onInput) {
    this.onInput = onInput;
    this.enabled = false;
    this.hasZero = false;
    this.zeroHeading = 0;
    this.baselineElev = 15;
    this.prevElev = 15;
    this.prevTime = 0;
    this.armed = true;
    this.peakElev = 15;
    this.fireSeq = 0;
    this.smoothedYaw = 0;
    this._handler = this._onOrient.bind(this);
  }

  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }
    if (!('DeviceOrientationEvent' in window)) return false;

    this.enabled = true;
    this.hasZero = false;
    window.addEventListener('deviceorientation', this._handler, true);
    return true;
  }

  disable() {
    this.enabled = false;
    window.removeEventListener('deviceorientation', this._handler, true);
  }

  _onOrient(ev) {
    if (!this.enabled || (ev.alpha === null && ev.beta === null)) return;
    const now = performance.now();
    const { headingDeg, elevationDeg } = computeGunGyroAxes(ev.alpha, ev.beta);
    if (!this.hasZero) {
      this.hasZero = true;
      this.zeroHeading = headingDeg;
      this.baselineElev = elevationDeg;
      this.prevElev = elevationDeg;
      this.prevTime = now;
      return;
    }
    const dt = Math.max(0.005, Math.min(0.1, (now - this.prevTime) / 1000));
    this.prevTime = now;
    const vel = (elevationDeg - this.prevElev) / dt;
    this.prevElev = elevationDeg;

    if (elevationDeg < this.baselineElev) this.baselineElev = elevationDeg;
    else if (vel < 15) this.baselineElev += (elevationDeg - this.baselineElev) * dt * 1.6;

    const rise = elevationDeg - this.baselineElev;
    if (this.armed && rise >= 6.5 && vel >= 35) {
      this.armed = false;
      this.peakElev = elevationDeg;
      this.fireSeq++;
    } else if (!this.armed) {
      if (elevationDeg > this.peakElev) this.peakElev = elevationDeg;
      if (elevationDeg <= this.peakElev - 2.5) {
        this.armed = true;
        this.baselineElev = elevationDeg;
      }
    }

    const delta = wrapAngleDeg(headingDeg - this.zeroHeading);
    this.smoothedYaw = wrapAngleDeg(this.smoothedYaw + wrapAngleDeg(delta - this.smoothedYaw) * 0.3);
    if (this.onInput) {
      this.onInput({ yawDeg: this.smoothedYaw, fireSeq: this.fireSeq });
    }
  }
}
