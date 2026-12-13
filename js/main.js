import { SoundEngine } from './audio.js?v=1.0';
import {
  GunshotNetwork,
  MAX_MP_PLAYERS,
  generateRoomCode,
  getOrCreatePersistentCtrlCode,
  getSavedNickname,
  saveNickname
} from './network.js?v=1.0';
import { GunGyroController, DirectMobileGunGyro } from './controller.js?v=1.0';
import { GunshotGame } from './game.js?v=1.0';
import { WEAPON_CATALOG, PAINT_SWATCHES, getWeaponById } from './weaponCatalog.js?v=1.0';

function getRouteInfo() {
  const hash = window.location.hash || '';
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'controller') {
    return {
      mode: 'controller',
      ctrlRoom: (params.get('room') || '').trim().toUpperCase(),
      joinRoom: ''
    };
  }
  if (hash.startsWith('#controller/')) {
    return {
      mode: 'controller',
      ctrlRoom: hash.replace('#controller/', '').trim().toUpperCase(),
      joinRoom: ''
    };
  }
  return {
    mode: 'host',
    ctrlRoom: '',
    joinRoom: (params.get('join') || '').trim().toUpperCase()
  };
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('hud-toast');
  const txt = document.getElementById('hud-toast-text');
  if (!el || !txt) return;
  txt.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.style.opacity = '0';
  }, 2300);
}

function copyTextWithFallback(text, successMsg = '링크 복사 완료!') {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast(successMsg))
      .catch(() => fallbackCopy(text, successMsg));
  } else {
    fallbackCopy(text, successMsg);
  }
}

function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(successMsg);
  } catch {}
  document.body.removeChild(ta);
}

async function nativeShareOrCopy({ title, text, url, copyMsg }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  copyTextWithFallback(url, copyMsg || '링크 복사 완료!');
}

function hexToCss(hexNum) {
  return '#' + (hexNum >>> 0).toString(16).padStart(6, '0');
}

function bootstrap() {
  if (typeof window.lucide !== 'undefined') {
    window.lucide.createIcons();
  }

  const route = getRouteInfo();
  const CTRL_CODE = route.ctrlRoom || getOrCreatePersistentCtrlCode();

  const sound = new SoundEngine();
  const network = new GunshotNetwork(CTRL_CODE);
  const controller = new GunGyroController(network);

  let game = null;
  let hostInitialized = false;
  let selectedWeaponId = WEAPON_CATALOG[0].id;
  let playerNickname = getSavedNickname();
  let guestReady = true;
  let activeDockTab = 'garage'; // 'garage' | 'multi'

  const directGyro = new DirectMobileGunGyro(inp => {
    if (game) {
      game.applyRemoteInput({
        yawDeg: inp.yawDeg,
        forward: game.keyInput.forward ? 1 : 0,
        backward: game.keyInput.backward ? 1 : 0,
        fireSeq: inp.fireSeq,
        fireHeld: game.keyInput.fireHeld
      });
    }
  });

  function getBaseAppUrl(overrideBase) {
    let base = (overrideBase || '').trim();
    if (!base) {
      const inp = document.getElementById('custom-host-url');
      if (inp && inp.value.trim()) base = inp.value.trim();
    }
    if (!base) {
      const href = window.location.href;
      if (href.startsWith('http://') || href.startsWith('https://')) {
        base = href.split('#')[0].split('?')[0];
      } else {
        base = 'https://shaunkimdev.github.io/gogogunshot/';
      }
    }
    return base.split('#')[0].split('?')[0];
  }

  function getControllerUrl(overrideBase) {
    return `${getBaseAppUrl(overrideBase)}?mode=controller&room=${network.roomId}`;
  }

  function getMultiplayerInviteUrl(roomCode) {
    return `${getBaseAppUrl('')}?join=${encodeURIComponent(roomCode)}`;
  }

  function switchDockTab(tabName) {
    activeDockTab = tabName === 'multi' ? 'multi' : 'garage';
    const btnG = document.getElementById('tab-btn-garage');
    const btnM = document.getElementById('tab-btn-multi');
    const panG = document.getElementById('tab-panel-garage');
    const panM = document.getElementById('tab-panel-multi');

    if (btnG) btnG.classList.toggle('active', activeDockTab === 'garage');
    if (btnM) btnM.classList.toggle('active', activeDockTab === 'multi');
    if (panG) panG.classList.toggle('hidden', activeDockTab !== 'garage');
    if (panM) {
      panM.classList.toggle('hidden', activeDockTab !== 'multi');
      panM.classList.toggle('flex', activeDockTab === 'multi');
    }
  }

  function getActivePaintHex(weapon) {
    if (game && weapon.id === selectedWeaponId) {
      return game.getCurrentPaintHex();
    }
    if (game && game.customPaints && game.customPaints.has(weapon.id)) {
      return game.customPaints.get(weapon.id);
    }
    return weapon.paintColor;
  }

  function getCurrentPlayerProfile() {
    const w = getWeaponById(selectedWeaponId);
    return {
      name: playerNickname,
      weaponId: w.id,
      paintColor: getActivePaintHex(w)
    };
  }

  function renderPaintSwatches() {
    const wrap = document.getElementById('paint-swatch-list');
    const nameEl = document.getElementById('paint-color-name');
    const picker = document.getElementById('custom-paint-picker');
    if (!wrap) return;

    const currentHex = getActivePaintHex(getWeaponById(selectedWeaponId));
    const currentCss = hexToCss(currentHex);
    if (picker) picker.value = currentCss;

    const matchedSwatch = PAINT_SWATCHES.find(s => s.hex === currentHex);
    if (nameEl) {
      nameEl.textContent = matchedSwatch ? matchedSwatch.name : `Custom (${currentCss.toUpperCase()})`;
    }

    wrap.innerHTML = '';
    PAINT_SWATCHES.forEach(sw => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = sw.name;
      btn.className = `paint-swatch ${sw.hex === currentHex ? 'active' : ''}`;
      btn.style.background = sw.css;
      btn.addEventListener('click', () => {
        if (game) {
          game.setWeaponPaintColor(sw.hex, sw.name);
        }
        network.updateLocalPlayerMeta({ paintColor: sw.hex });
        renderPaintSwatches();
        renderWeaponShowroomCards();
      });
      wrap.appendChild(btn);
    });
  }

  function renderWeaponShowroomCards() {
    const list = document.getElementById('weapon-selector-list');
    if (!list) return;
    list.innerHTML = '';

    WEAPON_CATALOG.forEach(w => {
      const paintCss = hexToCss(getActivePaintHex(w));
      const isSel = w.id === selectedWeaponId;
      const badgeColor = w.bodyStyle === 'rifle'
        ? 'text-amber-300'
        : w.bodyStyle === 'shotgun'
          ? 'text-cyan-300'
          : 'text-emerald-300';

      const traitChip = w.bodyStyle === 'rifle'
        ? '2-BURST AUTO'
        : w.bodyStyle === 'shotgun'
          ? '7-PELLET BLAST'
          : 'RAIL PIERCE';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `car-card ${isSel ? 'selected' : ''} w-full text-left rounded-2xl p-3 flex items-center gap-3 cursor-pointer`;
      btn.innerHTML = `
        <span class="w-4 h-12 rounded-full shrink-0 border border-white/30 shadow-inner" style="background:${paintCss}"></span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono-race text-[10px] font-black ${badgeColor} tracking-wider">${w.heroBadge}</span>
            <span class="font-mono-race text-[10px] font-bold text-slate-300 shrink-0">${w.rpmLabel}</span>
          </div>
          <div class="flex items-center justify-between gap-2 mt-0.5">
            <span class="font-mono-race text-sm font-black text-white truncate">${w.name}</span>
            <span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-slate-200 shrink-0">${traitChip}</span>
          </div>
          <div class="text-[11px] text-slate-300/85 truncate mt-0.5">${w.tagline}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        selectedWeaponId = w.id;
        if (game) game.selectWeapon(w.id, true);
        const activeHex = getActivePaintHex(w);
        network.updateLocalPlayerMeta({ weaponId: w.id, paintColor: activeHex });
        renderWeaponShowroomCards();
        renderPaintSwatches();
        updateSelectedWeaponSpecs(w);
      });
      list.appendChild(btn);
    });

    updateSelectedWeaponSpecs(getWeaponById(selectedWeaponId));
  }

  function updateSelectedWeaponSpecs(w) {
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    const setBar = (id, pct) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${pct}%`;
    };

    setTxt('showroom-hero-badge', w.heroBadge);
    setTxt('showroom-weapon-name', w.name);
    setTxt('showroom-weapon-cat', w.category);
    setTxt('showroom-weapon-tagline', w.tagline);
    setTxt('showroom-trait-summary', w.traitSummary);
    setTxt('spec-rpm', w.rpmLabel);

    setBar('spec-bar-damage', w.ratings.damage);
    setBar('spec-bar-firerate', w.ratings.firerate);
    setBar('spec-bar-range', w.ratings.range);
    setBar('spec-bar-mobility', w.ratings.mobility);
    setBar('spec-bar-mag', w.ratings.mag);
  }

  function renderMultiplayerLobbyUI(snapshot) {
    const snap = snapshot || network.getLobbySnapshot();
    const idlePanel = document.getElementById('mp-idle-panel');
    const activePanel = document.getElementById('mp-active-panel');
    const roomCodeTxt = document.getElementById('mp-room-code-text');
    const countPill = document.getElementById('mp-player-count-pill');
    const tabCount = document.getElementById('mp-tab-count');
    const hudBadge = document.getElementById('hud-mp-badge');
    const rosterList = document.getElementById('mp-roster-list');
    const startBtnLabel = document.getElementById('btn-start-game-label');

    const inRoom = snap.role !== 'solo';
    if (idlePanel) idlePanel.classList.toggle('hidden', inRoom);
    if (activePanel) {
      activePanel.classList.toggle('hidden', !inRoom);
      activePanel.classList.toggle('flex', inRoom);
    }

    if (tabCount) tabCount.textContent = inRoom ? `${snap.players.length}/${MAX_MP_PLAYERS}` : '8P';
    if (hudBadge) hudBadge.textContent = inRoom ? `${snap.roomCode} (${snap.players.length}/8)` : '8인 멀티방';

    if (inRoom) {
      if (roomCodeTxt) roomCodeTxt.textContent = snap.roomCode;
      if (countPill) countPill.textContent = `${snap.players.length}/${MAX_MP_PLAYERS}명`;

      const inviteQrWrap = document.getElementById('mp-invite-qr');
      if (inviteQrWrap && inviteQrWrap.dataset.renderedRoom !== snap.roomCode) {
        inviteQrWrap.dataset.renderedRoom = snap.roomCode;
        inviteQrWrap.innerHTML = '';
        const invUrl = getMultiplayerInviteUrl(snap.roomCode);
        if (typeof window.QRCode !== 'undefined') {
          try {
            new window.QRCode(inviteQrWrap, {
              text: invUrl,
              width: 96,
              height: 96,
              colorDark: '#0f172a',
              colorLight: '#ffffff',
              correctLevel: window.QRCode.CorrectLevel.M
            });
          } catch {}
        }
      }

      if (rosterList) {
        const bySlot = new Map(snap.players.map(p => [p.slot, p]));
        const cards = [];
        for (let s = 0; s < MAX_MP_PLAYERS; s++) {
          const pl = bySlot.get(s);
          if (pl) {
            const w = getWeaponById(pl.weaponId);
            const dotCss = hexToCss(pl.paintColor ?? w.paintColor);
            const isMe = pl.id === snap.localPlayerId;
            const roleTag = pl.isHost ? 'HOST' : (pl.ready ? 'READY' : 'WAIT');
            const roleClass = pl.isHost
              ? 'bg-amber-500/25 text-amber-300 border-amber-400/40'
              : pl.ready
                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/40'
                : 'bg-slate-800 text-slate-400 border-white/10';

            cards.push(`
              <div class="rounded-xl px-2.5 py-2 border ${isMe ? 'bg-amber-500/15 border-amber-400/45' : 'bg-slate-900/75 border-white/10'} flex items-center justify-between gap-1.5">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="font-mono-race text-[10px] font-black text-slate-400">P${s + 1}</span>
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30" style="background:${dotCss}"></span>
                  <div class="min-w-0">
                    <div class="text-[11px] font-extrabold text-white truncate">${pl.name}${isMe ? ' (나)' : ''}</div>
                    <div class="font-mono-race text-[9px] text-cyan-300">${w.shortName}</div>
                  </div>
                </div>
                <span class="font-mono-race text-[9px] font-black px-1.5 py-0.5 rounded border shrink-0 ${roleClass}">${roleTag}</span>
              </div>
            `);
          } else {
            cards.push(`
              <div class="rounded-xl px-2.5 py-2 border border-dashed border-white/10 bg-white/[0.02] flex items-center justify-between text-[10px] text-slate-500">
                <span class="font-mono-race font-bold">P${s + 1}</span>
                <span>빈 슬롯 (초대 가능)</span>
              </div>
            `);
          }
        }
        rosterList.innerHTML = cards.join('');
      }
    }

    if (startBtnLabel) {
      if (!inRoom) {
        startBtnLabel.textContent = 'LAUNCH TACTICAL MISSION';
      } else if (snap.role === 'host') {
        startBtnLabel.textContent = `START SQUAD MISSION (${snap.players.length}/8명 투입)`;
      } else {
        startBtnLabel.textContent = guestReady
          ? 'READY 완료 ✓ (방장이 출격 시 시작!)'
          : '준비 완료 누르기 (CLICK TO READY)';
      }
    }

    if (game) {
      game.syncMultiplayerLobby(snap);
    }
  }

  function showFinishModal(summary) {
    const modal = document.getElementById('finish-modal');
    if (!modal) return;

    const titleEl = document.getElementById('finish-title');
    const subEl = document.getElementById('finish-subtitle');
    const scEl = document.getElementById('finish-score');
    const klEl = document.getElementById('finish-kills');
    const acEl = document.getElementById('finish-accuracy');
    const listEl = document.getElementById('finish-standings-list');

    if (titleEl) titleEl.textContent = summary.victory ? 'RIVIERA MISSION COMPLETE' : 'TACTICAL DEBRIEF';
    if (subEl) subEl.textContent = summary.subtitle;
    if (scEl) scEl.textContent = summary.score.toLocaleString();
    if (klEl) klEl.textContent = `${summary.kills} KILLS`;
    if (acEl) acEl.textContent = `${summary.accuracy}% (${summary.headshots} HS)`;

    if (listEl) {
      const rows = [{ name: `${playerNickname} (나)`, score: summary.score, kills: summary.kills, isMe: true }];
      if (game) {
        game.remoteSquad.forEach(av => {
          rows.push({ name: av.name, score: av.score, kills: av.kills, isMe: false });
        });
      }
      rows.sort((a, b) => b.score - a.score);
      listEl.innerHTML = rows
        .map(
          (r, idx) => `
          <div class="flex items-center justify-between px-3 py-2 rounded-xl border ${
            r.isMe ? 'bg-amber-500/15 border-amber-400/45 text-white' : 'bg-slate-950/60 border-white/10 text-slate-200'
          }">
            <div class="flex items-center gap-2">
              <span class="font-mono-race text-xs font-black text-amber-300">#${idx + 1}</span>
              <span class="text-xs font-bold">${r.name}</span>
            </div>
            <div class="font-mono-race text-xs font-bold text-cyan-300">${r.score.toLocaleString()} PTS · ${r.kills}K</div>
          </div>`
        )
        .join('');
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function openShowroomOverlay(preferredTab = null) {
    const finishModal = document.getElementById('finish-modal');
    if (finishModal) {
      finishModal.classList.add('hidden');
      finishModal.classList.remove('flex');
    }
    const modal = document.getElementById('qr-modal');
    if (modal) modal.classList.remove('hidden');
    if (preferredTab) switchDockTab(preferredTab);
    if (game) game.setShowroomMode(true);
    const inp = document.getElementById('custom-host-url');
    renderQRCode(inp ? inp.value : '');
    renderWeaponShowroomCards();
    renderPaintSwatches();
    renderMultiplayerLobbyUI();
  }

  function closeShowroomAndLaunch() {
    const modal = document.getElementById('qr-modal');
    if (modal) modal.classList.add('hidden');
    if (game) {
      sound.init();
      game.setShowroomMode(false);
      if (!game.state.started && game.state.countdown <= 0) {
        game.resetMission(true);
      }
    }
  }

  function renderQRCode(overrideBase) {
    const container = document.getElementById('qr-container');
    if (!container) return;
    container.innerHTML = '';

    const url = getControllerUrl(overrideBase);
    const urlInput = document.getElementById('custom-host-url');
    if (urlInput && !overrideBase && window.location.href.startsWith('http')) {
      urlInput.value = window.location.href.split('#')[0].split('?')[0];
    }

    const codeEl = document.getElementById('qr-room-code');
    if (codeEl) codeEl.textContent = network.roomId;

    const warnEl = document.getElementById('qr-local-warning');
    if (warnEl) {
      const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
      warnEl.classList.toggle('hidden', !isLocal);
    }

    if (typeof window.QRCode !== 'undefined') {
      try {
        new window.QRCode(container, {
          text: url,
          width: 110,
          height: 110,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.M
        });
      } catch {
        container.innerHTML = `<div class="text-xs text-slate-300 p-2">코드: <b>${network.roomId}</b></div>`;
      }
    } else {
      container.innerHTML = `<div class="text-xs text-slate-300 p-2">코드: <b>${network.roomId}</b></div>`;
    }
  }

  function ensureHostInitialized() {
    if (hostInitialized) return;
    hostInitialized = true;

    game = new GunshotGame({
      sound,
      onTelemetry: data => network.sendTelemetry(data),
      onLocalState: pkt => network.sendLocalCombatState(pkt),
      onToast: showToast,
      onMatchFinish: summary => showFinishModal(summary)
    });
    game.init();

    const nickInput = document.getElementById('mp-nickname-input');
    if (nickInput) nickInput.value = playerNickname;

    renderWeaponShowroomCards();
    renderPaintSwatches();
    renderQRCode();
    renderMultiplayerLobbyUI();
    network.initHost();

    if (route.joinRoom) {
      switchDockTab('multi');
      const joinInp = document.getElementById('mp-join-code-input');
      if (joinInp) joinInp.value = route.joinRoom;
      network.joinMultiplayerRoom({
        roomCode: route.joinRoom,
        playerProfile: getCurrentPlayerProfile()
      });
    }
  }

  function switchView(targetMode) {
    const hostEl = document.getElementById('host-view');
    const ctrlEl = document.getElementById('controller-view');

    if (targetMode === 'controller') {
      if (hostEl) hostEl.classList.add('hidden');
      if (ctrlEl) {
        ctrlEl.classList.remove('hidden');
        ctrlEl.classList.add('flex');
      }
      controller.activate(network.roomId);
    } else {
      controller.deactivate();
      if (ctrlEl) {
        ctrlEl.classList.add('hidden');
        ctrlEl.classList.remove('flex');
      }
      if (hostEl) hostEl.classList.remove('hidden');
      ensureHostInitialized();
    }
  }

  // =========================================================================
  // NETWORK CALLBACKS
  // =========================================================================
  network.onHostStatus = (connected, msg) => {
    const dot = document.getElementById('conn-dot');
    const lbl = document.getElementById('conn-label');
    const peerMsg = document.getElementById('peer-status-msg');

    const dotClass = connected
      ? 'w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]'
      : 'w-2.5 h-2.5 rounded-full bg-amber-400 pulse-dot';
    if (dot) dot.className = dotClass;
    if (lbl) lbl.textContent = msg;

    if (peerMsg) {
      peerMsg.className = connected
        ? 'text-[11px] text-emerald-300 font-bold flex items-center gap-1.5'
        : 'text-[11px] text-amber-300 flex items-center gap-1.5';
      peerMsg.innerHTML = `<span class="w-2 h-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400 pulse-dot'}"></span><span>${
        connected ? '스마트폰 자이로 총기 실시간 연결 완료!' : msg
      }</span>`;
    }

    if (connected) {
      showToast('스마트폰 양손 자이로 총기가 연결되었습니다!');
    }
  };

  network.onCtrlCodeChanged = newCode => {
    const codeEl = document.getElementById('qr-room-code');
    if (codeEl) codeEl.textContent = newCode;
    const inp = document.getElementById('custom-host-url');
    renderQRCode(inp ? inp.value : '');
  };

  network.onControllerInput = pkt => {
    if (game) game.applyRemoteInput(pkt);
  };

  network.onCtrlStatus = (ok, text) => {
    controller.setConnectionStatus(ok, text);
  };

  network.onTelemetry = data => {
    controller.updateTelemetry(data);
  };

  network.onMpLobbyUpdate = snap => {
    renderMultiplayerLobbyUI(snap);
  };

  network.onMpMatchStart = ({ settings }) => {
    if (!game) return;
    if (settings && settings.mode) game.setGameMode(settings.mode);
    const modal = document.getElementById('qr-modal');
    if (modal) modal.classList.add('hidden');
    sound.init();
    game.resetMission(true);
  };

  network.onMpWorldSnapshot = remotes => {
    if (game) {
      game.updateRemoteSquadSnapshot(remotes, { name: playerNickname });
    }
  };

  network.onMpStatusToast = msg => showToast(msg);

  // =========================================================================
  // UI BUTTON BINDINGS
  // =========================================================================
  controller.initUI();

  const on = (id, ev, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(ev, fn);
  };

  on('tab-btn-garage', 'click', () => switchDockTab('garage'));
  on('tab-btn-multi', 'click', () => switchDockTab('multi'));

  on('btn-open-qr', 'click', () => openShowroomOverlay('garage'));
  on('btn-open-garage', 'click', () => openShowroomOverlay('garage'));
  on('btn-open-mp-hud', 'click', () => openShowroomOverlay('multi'));
  on('btn-close-qr', 'click', () => {
    const modal = document.getElementById('qr-modal');
    if (modal) modal.classList.add('hidden');
    if (game) game.setShowroomMode(false);
  });

  on('btn-start-game', 'click', () => {
    if (network.mpRole === 'solo') {
      closeShowroomAndLaunch();
      if (game && game.state.finished) game.resetMission(true);
    } else if (network.mpRole === 'host') {
      network.hostStartMultiplayerMatch();
    } else {
      guestReady = !guestReady;
      network.updateLocalPlayerMeta({ ready: guestReady });
      renderMultiplayerLobbyUI();
    }
  });

  on('custom-paint-picker', 'input', ev => {
    const hex = parseInt(ev.target.value.replace('#', ''), 16);
    if (!Number.isNaN(hex)) {
      if (game) game.setWeaponPaintColor(hex);
      network.updateLocalPlayerMeta({ paintColor: hex });
      renderPaintSwatches();
      renderWeaponShowroomCards();
    }
  });

  on('btn-mode-timeattack', 'click', () => {
    document.getElementById('btn-mode-timeattack')?.classList.add('active');
    document.getElementById('btn-mode-survival')?.classList.remove('active');
    if (game) game.setGameMode('time-assault');
    network.mpSettings.mode = 'time-assault';
    showToast('작전 모드: TIME ASSAULT (적 처치 시 시간 연장)');
  });

  on('btn-mode-survival', 'click', () => {
    document.getElementById('btn-mode-survival')?.classList.add('active');
    document.getElementById('btn-mode-timeattack')?.classList.remove('active');
    if (game) game.setGameMode('citadel-wave');
    network.mpSettings.mode = 'citadel-wave';
    showToast('작전 모드: CITADEL WAVE (5웨이브 택티컬 제압)');
  });

  on('btn-toggle-autofire', 'click', ev => {
    if (!game) return;
    game.supplyDropsEnabled = !game.supplyDropsEnabled;
    const btn = ev.currentTarget;
    btn.textContent = game.supplyDropsEnabled ? '보급 드롭 ON' : '보급 드롭 OFF';
    btn.className = game.supplyDropsEnabled
      ? 'text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-500/20 border border-teal-400/50 text-teal-200 cursor-pointer'
      : 'text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-slate-300 cursor-pointer';
  });

  on('btn-share-ctrl', 'click', () => {
    nativeShareOrCopy({
      title: 'GOGO GUNSHOT — 내 스마트폰 자이로 총기',
      text: '링크를 열어 스마트폰을 두 손으로 총처럼 잡고 FPS 화면을 조준·발사하세요!',
      url: getControllerUrl(),
      copyMsg: '스마트폰 총기 연결 링크가 복사되었습니다!'
    });
  });

  on('btn-copy-link', 'click', () => {
    copyTextWithFallback(getControllerUrl(), '스마트폰 총기 링크 복사 완료!');
  });

  on('btn-rotate-ctrl-code', 'click', () => {
    const code = network.regeneratePersonalCtrlCode();
    showToast(`새 총기 페어링 코드 발급: ${code}`);
  });

  on('btn-update-qr', 'click', () => {
    const inp = document.getElementById('custom-host-url');
    renderQRCode(inp ? inp.value : '');
    showToast('QR 호스트 주소가 갱신되었습니다');
  });

  on('btn-open-controller-preview', 'click', () => switchView('controller'));
  on('btn-switch-controller', 'click', () => switchView('controller'));
  on('btn-ctrl-back-host', 'click', () => switchView('host'));

  on('btn-camera', 'click', () => game && game.toggleSightMode());
  on('btn-theme', 'click', () => game && game.cycleLightingTheme());
  on('btn-quality', 'click', () => game && game.togglePostFX());
  on('btn-assist', 'click', () => game && game.toggleAimAssist());

  on('btn-sound', 'click', () => {
    sound.init();
    const muted = sound.toggleMute();
    const icon = document.getElementById('sound-icon');
    if (icon) {
      icon.setAttribute('data-lucide', muted ? 'volume-x' : 'volume-2');
      if (typeof window.lucide !== 'undefined') window.lucide.createIcons();
    }
    showToast(muted ? '사운드 음소거' : '사운드 켜짐');
  });

  on('btn-restart', 'click', () => {
    if (game) {
      const modal = document.getElementById('qr-modal');
      if (modal) modal.classList.add('hidden');
      const finishModal = document.getElementById('finish-modal');
      if (finishModal) {
        finishModal.classList.add('hidden');
        finishModal.classList.remove('flex');
      }
      sound.init();
      game.resetMission(true);
    }
  });

  on('btn-direct-gyro', 'click', async () => {
    const active = await directGyro.toggle();
    const lbl = document.getElementById('direct-gyro-label');
    if (lbl) lbl.textContent = active ? '자이로 조준 ON' : '폰 자이로 조준';
    showToast(active ? '기기 직접 자이로 조준 & 들기 격발 활성화!' : '기기 직접 자이로 해제');
  });

  // Multiplayer Controls
  on('mp-nickname-input', 'change', ev => {
    playerNickname = saveNickname(ev.target.value);
    ev.target.value = playerNickname;
    network.updateLocalPlayerMeta({ name: playerNickname });
  });

  on('btn-mp-create', 'click', () => {
    network.createMultiplayerRoom({
      roomCode: generateRoomCode(),
      playerProfile: getCurrentPlayerProfile(),
      settings: { mode: game ? game.mode : 'time-assault' }
    });
  });

  on('btn-mp-join', 'click', () => {
    const inp = document.getElementById('mp-join-code-input');
    if (inp && inp.value.trim()) {
      network.joinMultiplayerRoom({
        roomCode: inp.value.trim(),
        playerProfile: getCurrentPlayerProfile()
      });
    }
  });

  on('btn-mp-leave', 'click', () => network.leaveMultiplayerRoom(false));

  on('btn-mp-share-invite', 'click', () => {
    if (!network.mpRoomCode) return;
    nativeShareOrCopy({
      title: `GOGO GUNSHOT — 8인 스쿼드 초대 (${network.mpRoomCode})`,
      text: `방 코드 ${network.mpRoomCode} 에 합류해 자이로 총기로 함께 싸우세요!`,
      url: getMultiplayerInviteUrl(network.mpRoomCode),
      copyMsg: '친구 초대 링크 복사 완료!'
    });
  });

  on('btn-mp-copy-invite', 'click', () => {
    if (!network.mpRoomCode) return;
    copyTextWithFallback(getMultiplayerInviteUrl(network.mpRoomCode), '친구 초대 링크 복사 완료!');
  });

  // Finish Modal Buttons
  on('btn-finish-garage', 'click', () => openShowroomOverlay('garage'));
  on('btn-play-again', 'click', () => {
    const finishModal = document.getElementById('finish-modal');
    if (finishModal) {
      finishModal.classList.add('hidden');
      finishModal.classList.remove('flex');
    }
    if (game) {
      sound.init();
      game.resetMission(true);
    }
  });

  // Keyboard 'G' opens/toggles Armory Showroom
  window.addEventListener('keydown', ev => {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    if (ev.code === 'KeyG') {
      const modal = document.getElementById('qr-modal');
      if (modal && modal.classList.contains('hidden')) {
        openShowroomOverlay();
      } else {
        closeShowroomAndLaunch();
      }
    } else if (ev.code === 'KeyT') {
      if (game && !game.showroomMode) {
        game.resetMission(true);
      }
    }
  });

  // Launch appropriate initial view
  if (route.mode === 'controller') {
    switchView('controller');
  } else {
    switchView('host');
  }
}

bootstrap();
