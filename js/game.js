(() => {
  const GAME_WIDTH = 1280;
  const GAME_HEIGHT = 720;
  const FLOOR_Y = 635;
  const LEFT_WALL = 225;
  const RIGHT_WALL = 1055;
  const MIN_SEPARATION = 125;
  const ROUND_SECONDS = 60;
  const NAME_STORAGE_KEY = 'ringRumble_playerName';
  const CHAR_STORAGE_KEY = 'ringRumble_character';

  const isTouchDevice = () =>
    'ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);

  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getSafeInsetsPx() {
    const cs = getComputedStyle(document.documentElement);
    return {
      top: parseFloat(cs.getPropertyValue('--sat')) || 0,
      right: parseFloat(cs.getPropertyValue('--sar')) || 0,
      bottom: parseFloat(cs.getPropertyValue('--sab')) || 0,
      left: parseFloat(cs.getPropertyValue('--sal')) || 0
    };
  }

  // Characters ~60% of 720p screen height (432px), feet aligned at FLOOR_Y
  const POSE_META = {
    boy_idle:  { w: 1097, h: 1434, maxY: 1419, scale: 432 / 1412 },
    boy_punch: { w: 1097, h: 1434, maxY: 1399, scale: 432 / 1412 },
    boy_kick:  { w: 1097, h: 1434, maxY: 1412, scale: 432 / 1412 },
    boy_block: { w: 1097, h: 1434, maxY: 1413, scale: 432 / 1412 },
    boy_win:   { w: 1097, h: 1434, maxY: 1415, scale: 432 / 1412 },
    girl_idle:  { w: 1024, h: 1536, maxY: 1531, scale: 432 / 1530 },
    girl_punch: { w: 1024, h: 1536, maxY: 1482, scale: 432 / 1530 },
    girl_kick:  { w: 1024, h: 1536, maxY: 1491, scale: 432 / 1530 },
    girl_win:   { w: 1024, h: 1536, maxY: 1517, scale: 432 / 1530 }
  };

  let selectedMode = '1p';
  let selectedCharacter = 'boy';
  let onlineRole = null;
  let latestRoomData = null;
  let onlineHostName = 'Host';
  let onlineGuestName = 'Friend';
  let onlineHostChar = 'boy';
  let onlineGuestChar = 'girl';
  let activeSceneRef = null;
  let phaserGame = null;
  let firstGestureHandled = false;

  // DOM Elements
  const gameContainer = document.getElementById('game-container');
  const startOverlay = document.getElementById('start-overlay');
  const soundModal = document.getElementById('sound-modal');
  const controlsModal = document.getElementById('controls-modal');
  const layoutEditor = document.getElementById('layout-editor');
  const rotateOverlay = document.getElementById('rotate-overlay');
  const resultActions = document.getElementById('result-actions');
  const btnRematch = document.getElementById('btn-rematch');
  const btnResultMenu = document.getElementById('btn-result-menu');

  const btnFullscreen = document.getElementById('btn-fullscreen');
  const btnMode1p = document.getElementById('btn-mode-1p');
  const btnMode2p = document.getElementById('btn-mode-2p');
  const btnModeOnline = document.getElementById('btn-mode-online');
  const onlinePanel = document.getElementById('online-panel');
  const inputPlayerName = document.getElementById('input-player-name');
  const btnCreateRoom = document.getElementById('btn-create-room');
  const btnJoinRoom = document.getElementById('btn-join-room');
  const inputRoomCode = document.getElementById('input-room-code');
  const roomCodeBox = document.getElementById('room-code-box');
  const roomCodeDisplay = document.getElementById('room-code-display');
  const lobbyPlayersEl = document.getElementById('lobby-players');
  const lobbyHostNameEl = document.getElementById('lobby-host-name');
  const lobbyGuestNameEl = document.getElementById('lobby-guest-name');
  const lobbyHostCharEl = document.getElementById('lobby-host-char');
  const lobbyGuestCharEl = document.getElementById('lobby-guest-char');
  const onlineCharReadyEl = document.getElementById('online-char-ready');
  const lobbyCharButtonsEl = document.getElementById('lobby-char-buttons');
  const btnOnlineReady = document.getElementById('btn-online-ready');
  const btnLeaveRoom = document.getElementById('btn-leave-room');

  // Profile, Onboarding, Character Select, Friends & Invites DOM
  const hudProfileName = document.getElementById('hud-profile-name');
  const hudProfileId = document.getElementById('hud-profile-id');
  const hudProfileRecord = document.getElementById('hud-profile-record');
  const btnOpenProfile = document.getElementById('btn-open-profile');
  const btnOpenFriends = document.getElementById('btn-open-friends');
  const friendsBadge = document.getElementById('friends-badge');

  const onboardingModal = document.getElementById('onboarding-modal');
  const inputOnboardName = document.getElementById('input-onboard-name');
  const btnOnboardSave = document.getElementById('btn-onboard-save');
  const btnOnboardGoogle = document.getElementById('btn-onboard-google');
  const onboardStatus = document.getElementById('onboard-status');

  const profileModal = document.getElementById('profile-modal');
  const btnCloseProfile = document.getElementById('btn-close-profile');
  const profileIdVal = document.getElementById('profile-id-val');
  const btnCopyId = document.getElementById('btn-copy-id');
  const inputProfileRename = document.getElementById('input-profile-rename');
  const btnSaveRename = document.getElementById('btn-save-rename');
  const profileCharVal = document.getElementById('profile-char-val');
  const profileStatsVal = document.getElementById('profile-stats-val');
  const btnProfileGoogle = document.getElementById('btn-profile-google');
  const profileStatus = document.getElementById('profile-status');

  const characterModal = document.getElementById('character-modal');
  const btnCloseCharacter = document.getElementById('btn-close-character');
  const charGridEl = document.getElementById('char-grid');
  const btnCharConfirm = document.getElementById('btn-char-confirm');

  const friendsModal = document.getElementById('friends-modal');
  const btnCloseFriends = document.getElementById('btn-close-friends');
  const inputFriendId = document.getElementById('input-friend-id');
  const btnAddFriend = document.getElementById('btn-add-friend');
  const friendsStatus = document.getElementById('friends-status');
  const friendRequestsSection = document.getElementById('friend-requests-section');
  const friendRequestsList = document.getElementById('friend-requests-list');
  const friendsList = document.getElementById('friends-list');

  const inviteBanner = document.getElementById('invite-banner');
  const inviteMessage = document.getElementById('invite-message');
  const btnInviteAccept = document.getElementById('btn-invite-accept');
  const btnInviteDecline = document.getElementById('btn-invite-decline');

  // Admin Panel & Confirmation Modal DOM
  const adminModal = document.getElementById('admin-modal');
  const btnCloseAdmin = document.getElementById('btn-close-admin');
  const tabAdminPlayers = document.getElementById('tab-admin-players');
  const tabAdminChars = document.getElementById('tab-admin-chars');
  const tabAdminRooms = document.getElementById('tab-admin-rooms');
  const btnAdminRefresh = document.getElementById('btn-admin-refresh');
  const panelAdminPlayers = document.getElementById('panel-admin-players');
  const panelAdminChars = document.getElementById('panel-admin-chars');
  const panelAdminRooms = document.getElementById('panel-admin-rooms');
  const inputAdminSearch = document.getElementById('input-admin-search');
  const adminPlayersList = document.getElementById('admin-players-list');
  const adminCharsList = document.getElementById('admin-chars-list');
  const adminRoomsList = document.getElementById('admin-rooms-list');
  const btnAdminDeleteInactive = document.getElementById('btn-admin-delete-inactive');
  const charFormTitle = document.getElementById('char-form-title');
  const inputCharName = document.getElementById('input-char-name');
  const inputCharScale = document.getElementById('input-char-scale');
  const inputCharFoot = document.getElementById('input-char-foot');
  const charPosePickersEl = document.getElementById('char-pose-pickers');
  const btnSaveChar = document.getElementById('btn-save-char');
  const btnCancelCharEdit = document.getElementById('btn-cancel-char-edit');
  const adminStatus = document.getElementById('admin-status');

  const confirmModal = document.getElementById('confirm-modal');
  const confirmTitle = document.getElementById('confirm-title');
  const confirmMessage = document.getElementById('confirm-message');
  const confirmInputWrap = document.getElementById('confirm-input-wrap');
  const confirmInput = document.getElementById('confirm-input');
  const btnConfirmYes = document.getElementById('btn-confirm-yes');
  const btnConfirmNo = document.getElementById('btn-confirm-no');
  const onlineStatus = document.getElementById('online-status');
  const p1ControlsSummary = document.getElementById('p1-controls-summary');
  const p2ControlsCol = document.getElementById('p2-controls-col');
  const btnStart = document.getElementById('btn-start');
  const btnControls = document.getElementById('btn-controls');
  const btnSounds = document.getElementById('btn-sounds');
  const btnCloseSounds = document.getElementById('btn-close-sounds');
  const soundRows = document.getElementById('sound-rows');
  const soundStatus = document.getElementById('sound-status');
  const chkMuteOpponent = document.getElementById('chk-mute-opponent');
  const btnAudioMeme = document.getElementById('btn-audio-meme');
  const btnAudioCustom = document.getElementById('btn-audio-custom');
  const btnAudioMix = document.getElementById('btn-audio-mix');

  function syncAudioModeUI() {
    if (!window.soundManager) return;
    const mode = window.soundManager.audioMode;
    btnAudioMeme.classList.toggle('go', mode === 'meme');
    btnAudioCustom.classList.toggle('go', mode === 'custom');
    btnAudioMix.classList.toggle('go', mode === 'mix');
  }

  [btnAudioMeme, btnAudioCustom, btnAudioMix].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      const m = btn.dataset.audioMode;
      window.soundManager.setAudioMode(m);
      syncAudioModeUI();
      const labels = { meme: 'Meme Audio', custom: 'Custom Audio', mix: 'Mix Both (Meme + Custom)' };
      soundStatus.textContent = `Audio mode set to: ${labels[m]}`;
    });
  });
  syncAudioModeUI();

  if (chkMuteOpponent && window.soundManager) {
    chkMuteOpponent.checked = window.soundManager.muteOpponentSounds;
    chkMuteOpponent.addEventListener('change', () => {
      window.soundManager.setMuteOpponentSounds(chkMuteOpponent.checked);
    });
  }

  const btnCloseControls = document.getElementById('btn-close-controls');
  const tabLaptop = document.getElementById('tab-laptop');
  const tabPhone = document.getElementById('tab-phone');
  const panelLaptop = document.getElementById('panel-laptop');
  const panelPhone = document.getElementById('panel-phone');
  const p1KeybindsEl = document.getElementById('p1-keybinds');
  const p2KeybindsEl = document.getElementById('p2-keybinds');
  const keybindStatus = document.getElementById('keybind-status');
  const btnResetControls = document.getElementById('btn-reset-controls');
  const btnEditLayout = document.getElementById('btn-edit-layout');
  const editorStage = document.getElementById('editor-stage');
  const controlSizeSlider = document.getElementById('control-size-slider');
  const selectedControlLabel = document.getElementById('selected-control-label');
  const btnEditorReset = document.getElementById('btn-editor-reset');
  const btnEditorDone = document.getElementById('btn-editor-done');

  try {
    const savedChar = localStorage.getItem(CHAR_STORAGE_KEY);
    if (savedChar) selectedCharacter = savedChar;
  } catch (e) {}

  function getEnabledCharsList() {
    if (window.onlineManager && typeof window.onlineManager.getEnabledCharacters === 'function') {
      const list = window.onlineManager.getEnabledCharacters();
      if (list.length > 0) return list;
    }
    return [
      { id: 'boy', name: 'Boy (Blue Gloves)', poses: { idle: { url: 'assets/boy_idle.png' }, win: { url: 'assets/boy_win.png' } } },
      { id: 'girl', name: 'Girl (Red Gloves)', poses: { idle: { url: 'assets/girl_idle.png' }, win: { url: 'assets/girl_win.png' } } }
    ];
  }

  function renderCharacterSelectGrid() {
    const enabled = getEnabledCharsList();
    if (!enabled.some((c) => c.id === selectedCharacter)) {
      selectedCharacter = enabled[0].id;
    }
    charGridEl.innerHTML = '';
    enabled.forEach((c) => {
      const isSel = c.id === selectedCharacter;
      const btn = document.createElement('button');
      btn.className = `char-option ${isSel ? 'selected' : ''}`;
      btn.dataset.char = c.id;

      const img = document.createElement('img');
      const poseObj = isSel ? (c.poses && (c.poses.win || c.poses.idle)) : (c.poses && c.poses.idle);
      img.src = (poseObj && poseObj.url) || 'assets/boy_idle.png';
      img.alt = c.name;

      const strong = document.createElement('strong');
      strong.textContent = c.name;

      btn.appendChild(img);
      btn.appendChild(strong);
      btn.addEventListener('click', () => setSelectedCharacter(c.id, true));
      charGridEl.appendChild(btn);
    });
  }

  function renderLobbyCharButtons() {
    const enabled = getEnabledCharsList();
    lobbyCharButtonsEl.innerHTML = '';
    const label = document.createElement('span');
    label.textContent = 'Your Fighter:';
    lobbyCharButtonsEl.appendChild(label);

    enabled.forEach((c) => {
      const btn = document.createElement('button');
      btn.className = `mini-btn ${selectedCharacter === c.id ? 'go' : ''}`;
      btn.textContent = c.name.split(' ')[0];
      btn.addEventListener('click', () => {
        setSelectedCharacter(c.id, true);
        if (window.onlineManager && window.onlineManager.roomCode) {
          window.onlineManager.setRoomCharacter(c.id);
        }
      });
      lobbyCharButtonsEl.appendChild(btn);
    });
  }

  function setSelectedCharacter(char, persistToCloud = true) {
    const enabled = getEnabledCharsList();
    selectedCharacter = enabled.some((c) => c.id === char) ? char : enabled[0].id;
    try {
      localStorage.setItem(CHAR_STORAGE_KEY, selectedCharacter);
    } catch (e) {}

    renderCharacterSelectGrid();
    renderLobbyCharButtons();

    if (persistToCloud && window.onlineManager && window.onlineManager.profile) {
      window.onlineManager.saveSelectedCharacter(selectedCharacter);
    }
  }
  setSelectedCharacter(selectedCharacter, false);

  function getPlayerDisplayName() {
    if (window.onlineManager && window.onlineManager.profile && window.onlineManager.profile.name) {
      return window.onlineManager.profile.name;
    }
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || 'Player';
    } catch (e) {
      return 'Player';
    }
  }

  function refreshProfileUI(profile) {
    if (!profile) return;
    hudProfileName.textContent = profile.name;
    hudProfileId.textContent = profile.playerId;
    hudProfileRecord.textContent = `${profile.wins || 0}W - ${profile.losses || 0}L`;

    profileIdVal.textContent = profile.playerId;
    inputProfileRename.value = profile.name;
    profileCharVal.textContent = profile.character === 'girl' ? 'Girl' : 'Boy';
    profileStatsVal.textContent = `${profile.wins || 0} Wins - ${profile.losses || 0} Losses`;

    if (profile.character === 'boy' || profile.character === 'girl') {
      setSelectedCharacter(profile.character, false);
    }

    if (window.onlineManager && window.onlineManager.isGoogleLinked) {
      btnProfileGoogle.textContent = 'Google Account Linked';
      btnProfileGoogle.disabled = true;
    } else {
      btnProfileGoogle.textContent = 'Sign in with Google';
      btnProfileGoogle.disabled = false;
    }
  }

  function updateControlsSummary() {
    const cm = window.controlsManager;
    const p1 = cm.settings.keys.p1;
    const p2 = cm.settings.keys.p2;
    p1ControlsSummary.innerHTML = `
      <strong>Player 1 (Boy)</strong>
      <span>${cm.formatKeyCode(p1.left)} / ${cm.formatKeyCode(p1.right)}: Move</span>
      <span>${cm.formatKeyCode(p1.punch)}: Punch &bull; ${cm.formatKeyCode(p1.kick)}: Kick &bull; ${cm.formatKeyCode(p1.block)}: Block</span>
    `;
    if (isTouchDevice()) {
      p2ControlsCol.innerHTML = `
        <strong>Mobile Controls</strong>
        <span>Left Stick: Move</span>
        <span>Right: Punch / Kick / Block</span>
      `;
    } else {
      p2ControlsCol.innerHTML = `
        <strong>Player 2 (Girl)</strong>
        <span>${cm.formatKeyCode(p2.left)} / ${cm.formatKeyCode(p2.right)}: Move</span>
        <span>${cm.formatKeyCode(p2.punch)}: Punch &bull; ${cm.formatKeyCode(p2.kick)}: Kick &bull; ${cm.formatKeyCode(p2.block)}: Block</span>
      `;
    }
  }

  if (isTouchDevice()) {
    btnMode2p.style.display = 'none';
  }
  updateControlsSummary();

  function setMode(mode) {
    selectedMode = mode;
    btnMode1p.classList.toggle('active', mode === '1p');
    btnMode2p.classList.toggle('active', mode === '2p');
    btnModeOnline.classList.toggle('active', mode === 'online');

    const isOnline = mode === 'online';
    onlinePanel.classList.toggle('hidden', !isOnline);
    btnStart.classList.toggle('hidden', isOnline);

    if (!isOnline && window.onlineManager && window.onlineManager.roomCode) {
      leaveOnlineLobby();
    }
  }

  btnMode1p.addEventListener('click', () => setMode('1p'));
  btnMode2p.addEventListener('click', () => setMode('2p'));
  btnModeOnline.addEventListener('click', () => setMode('online'));

  async function requestFullscreenAndLandscape() {
    const el = document.documentElement;
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      }
    } catch (e) {
      // Unsupported
    }
    try {
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch (e) {
      // Unsupported
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      } else {
        await requestFullscreenAndLandscape();
      }
    } catch (e) {
      // Unsupported
    }
  }

  btnFullscreen.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFullscreen();
  });

  function onFirstUserGesture(e) {
    if (firstGestureHandled) return;
    if (e.target === btnFullscreen) return;
    firstGestureHandled = true;
    requestFullscreenAndLandscape();
  }
  window.addEventListener('pointerdown', onFirstUserGesture, { passive: true });

  function checkOrientation() {
    const isPortrait = window.innerHeight > window.innerWidth;
    rotateOverlay.classList.toggle('hidden', !isPortrait);

    if (phaserGame) {
      requestAnimationFrame(() => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        phaserGame.scale.resize(w, h);
        const scene = phaserGame.scene.getScene('FightScene');
        if (scene) {
          if (scene.scene.isActive() && scene.handleResize) scene.handleResize();
          if (isPortrait && scene.scene.isActive()) {
            scene.scene.pause();
          } else if (!isPortrait && scene.scene.isPaused()) {
            scene.scene.resume();
          }
        }
      });
    }
  }

  window.addEventListener('resize', checkOrientation);
  window.addEventListener('orientationchange', () => setTimeout(checkOrientation, 120));
  checkOrientation();

  let preloadedOpponentUid = null;
  let preloadOpponentPromise = null;

  function ensureOpponentSoundsPreloaded(data) {
    if (!window.onlineManager || !data) return;
    const oppUid = window.onlineManager.getOpponentUid();
    if (!oppUid || oppUid === preloadedOpponentUid) return;
    preloadedOpponentUid = oppUid;
    preloadOpponentPromise = window.onlineManager.preloadOpponentSounds(oppUid);
  }

  async function leaveOnlineLobby() {
    onlineRole = null;
    latestRoomData = null;
    preloadedOpponentUid = null;
    preloadOpponentPromise = null;
    if (window.soundManager) window.soundManager.clearOpponentSounds();
    roomCodeBox.classList.add('hidden');
    lobbyPlayersEl.classList.add('hidden');
    onlineCharReadyEl.classList.add('hidden');
    btnOnlineReady.textContent = 'READY';
    btnOnlineReady.classList.add('go');
    onlineStatus.textContent = 'Create a room, join with a code, or invite a friend.';
    if (window.onlineManager) {
      await window.onlineManager.leaveRoom();
    }
  }

  function updateLobbyNamesUI(data) {
    if (!data) return;
    onlineHostName = data.hostName || 'Host';
    onlineGuestName = data.guestName || 'Friend';
    onlineHostChar = data.hostChar || 'boy';
    onlineGuestChar = data.guestChar || 'girl';

    const getCharLabel = (id) => {
      if (window.onlineManager) return window.onlineManager.getCharacter(id).name.split(' ')[0];
      return id === 'girl' ? 'Girl' : 'Boy';
    };

    lobbyPlayersEl.classList.remove('hidden');
    lobbyHostNameEl.textContent = `Host: ${onlineHostName}`;
    lobbyHostCharEl.textContent = `${getCharLabel(onlineHostChar)} • ${data.hostReady ? 'Ready' : 'Not Ready'}`;

    if (data.guestName) {
      lobbyGuestNameEl.textContent = `Friend: ${onlineGuestName}`;
      lobbyGuestCharEl.textContent = `${getCharLabel(onlineGuestChar)} • ${data.guestReady ? 'Ready' : 'Not Ready'}`;
      onlineCharReadyEl.classList.remove('hidden');
    } else {
      lobbyGuestNameEl.textContent = 'Friend: Waiting...';
      lobbyGuestCharEl.textContent = '-';
      onlineCharReadyEl.classList.add('hidden');
    }

    const myReady = onlineRole === 'host' ? Boolean(data.hostReady) : Boolean(data.guestReady);
    btnOnlineReady.textContent = myReady ? 'UNREADY' : 'READY';
    btnOnlineReady.classList.toggle('go', !myReady);
  }

  let disconnectGraceTimer = null;
  let rematchInProgress = false;

  function clearDisconnectGrace() {
    if (disconnectGraceTimer) {
      clearTimeout(disconnectGraceTimer);
      disconnectGraceTimer = null;
    }
  }

  function handleConnectionChange(connected) {
    if (activeSceneRef && activeSceneRef.mode === 'online' && activeSceneRef.reconnectBanner) {
      activeSceneRef.reconnectBanner.setVisible(!connected);
    }
  }

  function handleRoomUpdate(data) {
    latestRoomData = data;

    if (!data || !data.status) {
      clearDisconnectGrace();
      if (activeSceneRef && activeSceneRef.mode === 'online' && !activeSceneRef.roundOver) {
        activeSceneRef.handleOpponentDisconnect('HOST CLOSED THE ROOM');
      } else if (onlineRole === 'guest') {
        onlineStatus.textContent = 'Host closed the room.';
        roomCodeBox.classList.add('hidden');
        lobbyPlayersEl.classList.add('hidden');
        onlineRole = null;
      }
      return;
    }

    updateLobbyNamesUI(data);
    ensureOpponentSoundsPreloaded(data);

    if (onlineRole === 'host') {
      if (data.status === 'waiting' && data.guestUid && data.guestName && data.guestConnected) {
        clearDisconnectGrace();
        if (data.hostReady && data.guestReady) {
          onlineStatus.textContent = 'Both players ready! Loading sounds...';
          Promise.resolve(preloadOpponentPromise).then(() => {
            if (onlineRole === 'host' && latestRoomData && latestRoomData.status === 'waiting') {
              window.onlineManager.setRoomStatus('playing');
              startOrRestartGame();
            }
          });
        } else {
          onlineStatus.textContent = `${data.guestName} joined! Pick your fighter and press READY.`;
        }
      } else if (data.status === 'playing') {
        if (data.guestConnected === false) {
          if (!disconnectGraceTimer && activeSceneRef && activeSceneRef.mode === 'online' && !activeSceneRef.roundOver) {
            disconnectGraceTimer = setTimeout(() => {
              disconnectGraceTimer = null;
              if (latestRoomData && latestRoomData.guestConnected === false && activeSceneRef && !activeSceneRef.roundOver) {
                activeSceneRef.handleOpponentDisconnect('OPPONENT DISCONNECTED');
              }
            }, 5000);
          }
        } else {
          clearDisconnectGrace();
        }
      }

      // Atomic rematch when both players set rematchReady
      if (
        !rematchInProgress &&
        data.rematchReady &&
        data.rematchReady.host === true &&
        data.rematchReady.guest === true &&
        activeSceneRef &&
        activeSceneRef.roundOver
      ) {
        rematchInProgress = true;
        const nextMatchId = (window.onlineManager.matchId || 1) + 1;
        window.onlineManager.atomicRematchReset(nextMatchId, {
          m: nextMatchId,
          x1: 390,
          x2: 890,
          h1: 100,
          h2: 100,
          s1: 'idle',
          s2: 'idle',
          p1: `${onlineHostChar}_idle`,
          p2: `${onlineGuestChar}_idle`,
          d1: 0,
          d2: 0,
          a1: null,
          a2: null,
          t: ROUND_SECONDS,
          lk: true,
          cd: '3',
          ro: false,
          wid: null,
          wb: '',
          wr: '',
          es: 0,
          ev: null
        }).then(() => {
          rematchInProgress = false;
          if (activeSceneRef) {
            window.soundManager.stopAllVoices();
            activeSceneRef.scene.restart();
          }
        }).catch((err) => {
          rematchInProgress = false;
          console.error('[Online] Rematch reset error:', err);
        });
      }
    } else if (onlineRole === 'guest') {
      if (data.hostConnected === false) {
        if (data.status === 'waiting') {
          onlineStatus.textContent = 'Host is switching apps / reconnecting...';
        } else if (data.status === 'playing' && !disconnectGraceTimer && activeSceneRef && !activeSceneRef.roundOver) {
          disconnectGraceTimer = setTimeout(() => {
            disconnectGraceTimer = null;
            if (latestRoomData && latestRoomData.hostConnected === false && activeSceneRef && !activeSceneRef.roundOver) {
              activeSceneRef.handleOpponentDisconnect('HOST DISCONNECTED');
            }
          }, 5000);
        }
        return;
      } else {
        clearDisconnectGrace();
        if (data.status === 'waiting') {
          onlineStatus.textContent = `Joined ${window.onlineManager.roomCode}! Waiting for host to start...`;
        }
      }

      if (data.status === 'playing' && startOverlay && !startOverlay.classList.contains('hidden')) {
        startOrRestartGame();
      } else if (
        activeSceneRef &&
        activeSceneRef.mode === 'online' &&
        typeof data.matchId === 'number' &&
        data.matchId > activeSceneRef.matchId
      ) {
        window.soundManager.stopAllVoices();
        activeSceneRef.scene.restart();
      }
    }

    if (activeSceneRef && activeSceneRef.mode === 'online') {
      activeSceneRef.onOnlineMeta(data);
    }
  }

  btnCreateRoom.addEventListener('click', async () => {
    if (!window.onlineManager) return;
    const playerName = getPlayerDisplayName();
    onlineStatus.textContent = 'Creating room...';
    try {
      onlineRole = 'host';
      const code = await window.onlineManager.createRoom(playerName, selectedCharacter, handleRoomUpdate, handleConnectionChange);
      roomCodeDisplay.textContent = code;
      roomCodeBox.classList.remove('hidden');
      onlineStatus.textContent = 'Share this code or invite a friend! Waiting for opponent...';
    } catch (err) {
      onlineRole = null;
      onlineStatus.textContent = err.message || 'Failed to create room.';
    }
  });

  btnJoinRoom.addEventListener('click', async () => {
    if (!window.onlineManager) return;
    const playerName = getPlayerDisplayName();
    const rawCode = inputRoomCode.value;
    onlineStatus.textContent = 'Joining room...';
    try {
      onlineRole = 'guest';
      const code = await window.onlineManager.joinRoom(playerName, rawCode, selectedCharacter, handleRoomUpdate, handleConnectionChange);
      roomCodeDisplay.textContent = code;
      roomCodeBox.classList.remove('hidden');
      onlineStatus.textContent = `Joined ${code}! Pick your fighter and press READY.`;
    } catch (err) {
      onlineRole = null;
      onlineStatus.textContent = err.message || 'Failed to join room.';
    }
  });

  btnOnlineReady.addEventListener('click', () => {
    if (window.soundManager) window.soundManager.ensureContext();
    if (!window.onlineManager || !latestRoomData) return;
    const cur = onlineRole === 'host' ? Boolean(latestRoomData.hostReady) : Boolean(latestRoomData.guestReady);
    window.onlineManager.setRoomReady(!cur);
  });

  btnLeaveRoom.addEventListener('click', leaveOnlineLobby);

  // Controls Customization Modal
  let listeningTarget = null;

  function cancelListening() {
    if (listeningTarget) {
      listeningTarget.btn.classList.remove('listening');
      listeningTarget = null;
      renderKeybinds();
    }
  }

  function renderKeybinds() {
    const cm = window.controlsManager;
    const actions = [
      { key: 'left', label: 'Move Left' },
      { key: 'right', label: 'Move Right' },
      { key: 'punch', label: 'Punch' },
      { key: 'kick', label: 'Kick' },
      { key: 'block', label: 'Block' }
    ];

    const buildList = (container, player) => {
      container.innerHTML = '';
      actions.forEach(({ key, label }) => {
        const row = document.createElement('div');
        row.className = 'keybind-row';
        const btn = document.createElement('button');
        btn.className = 'key-btn';
        btn.textContent = cm.formatKeyCode(cm.settings.keys[player][key]);
        btn.addEventListener('click', () => {
          cancelListening();
          listeningTarget = { player, action: key, btn };
          btn.classList.add('listening');
          btn.textContent = 'Press key...';
          keybindStatus.textContent = `Press a new key for ${player.toUpperCase()} ${label} (Escape to cancel).`;
        });
        const span = document.createElement('span');
        span.textContent = label;
        row.appendChild(span);
        row.appendChild(btn);
        container.appendChild(row);
      });
    };

    buildList(p1KeybindsEl, 'p1');
    buildList(p2KeybindsEl, 'p2');
    updateControlsSummary();
  }

  window.addEventListener('keydown', (e) => {
    if (!listeningTarget) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.code === 'Escape') {
      keybindStatus.textContent = 'Key binding cancelled.';
      cancelListening();
      return;
    }

    const res = window.controlsManager.setKey(listeningTarget.player, listeningTarget.action, e.code);
    if (!res.ok) {
      keybindStatus.textContent = res.error;
      cancelListening();
      return;
    }

    keybindStatus.textContent = `Updated key to "${window.controlsManager.formatKeyCode(e.code)}".`;
    listeningTarget = null;
    renderKeybinds();
  });

  btnControls.addEventListener('click', () => {
    keybindStatus.textContent = '';
    renderKeybinds();
    if (isTouchDevice()) {
      tabPhone.click();
    } else {
      tabLaptop.click();
    }
    controlsModal.classList.remove('hidden');
  });

  btnCloseControls.addEventListener('click', () => {
    cancelListening();
    controlsModal.classList.add('hidden');
  });

  tabLaptop.addEventListener('click', () => {
    tabLaptop.classList.add('active');
    tabPhone.classList.remove('active');
    panelLaptop.classList.remove('hidden');
    panelPhone.classList.add('hidden');
  });

  tabPhone.addEventListener('click', () => {
    cancelListening();
    tabPhone.classList.add('active');
    tabLaptop.classList.remove('active');
    panelPhone.classList.remove('hidden');
    panelLaptop.classList.add('hidden');
  });

  btnResetControls.addEventListener('click', () => {
    cancelListening();
    window.controlsManager.reset();
    keybindStatus.textContent = 'Controls reset to default.';
    renderKeybinds();
  });

  // Phone Layout Editor (uses CSS pixels directly so it matches in-game sizes)
  let selectedEditorKey = 'joystick';
  const editorLabels = { joystick: 'Joystick', punch: 'Punch', kick: 'Kick', block: 'Block' };

  function renderLayoutEditor() {
    editorStage.innerHTML = '';
    const stageRect = editorStage.getBoundingClientRect();
    const touch = window.controlsManager.settings.touch;

    Object.keys(editorLabels).forEach((key) => {
      const cfg = touch[key];
      const el = document.createElement('div');
      el.className = `editor-control ${selectedEditorKey === key ? 'selected' : ''}`;
      el.textContent = editorLabels[key];

      el.style.width = `${cfg.radius * 2}px`;
      el.style.height = `${cfg.radius * 2}px`;
      el.style.left = `${cfg.x * stageRect.width}px`;
      el.style.top = `${cfg.y * stageRect.height}px`;

      let dragging = false;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        selectedEditorKey = key;
        selectedControlLabel.textContent = editorLabels[key];
        controlSizeSlider.value = Math.round(window.controlsManager.settings.touch[key].radius);
        dragging = true;
        el.setPointerCapture(e.pointerId);
        document.querySelectorAll('.editor-control').forEach((n) => n.classList.remove('selected'));
        el.classList.add('selected');
      });

      el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const rect = editorStage.getBoundingClientRect();
        const xNorm = (e.clientX - rect.left) / rect.width;
        const yNorm = (e.clientY - rect.top) / rect.height;
        const curRadius = window.controlsManager.settings.touch[key].radius;
        window.controlsManager.setTouchControl(key, xNorm, yNorm, curRadius, rect.width, rect.height);
        const updated = window.controlsManager.settings.touch[key];
        el.style.left = `${updated.x * rect.width}px`;
        el.style.top = `${updated.y * rect.height}px`;
      });

      el.addEventListener('pointerup', () => {
        dragging = false;
      });

      editorStage.appendChild(el);
    });

    selectedControlLabel.textContent = editorLabels[selectedEditorKey];
    controlSizeSlider.value = Math.round(touch[selectedEditorKey].radius);
  }

  controlSizeSlider.addEventListener('input', () => {
    const rect = editorStage.getBoundingClientRect();
    const cfg = window.controlsManager.settings.touch[selectedEditorKey];
    window.controlsManager.setTouchControl(selectedEditorKey, cfg.x, cfg.y, Number(controlSizeSlider.value), rect.width, rect.height);
    renderLayoutEditor();
  });

  btnEditLayout.addEventListener('click', () => {
    layoutEditor.classList.remove('hidden');
    requestAnimationFrame(renderLayoutEditor);
  });

  btnEditorReset.addEventListener('click', () => {
    window.controlsManager.reset();
    renderLayoutEditor();
  });

  btnEditorDone.addEventListener('click', () => {
    layoutEditor.classList.add('hidden');
  });

  // Sound Customizer UI
  function renderSoundRows() {
    soundRows.innerHTML = '';
    const labels = { punch: 'Punch', kick: 'Kick', hit: 'Hit', win: 'Win' };
    window.soundManager.keys.forEach((key) => {
      const row = document.createElement('div');
      row.className = 'sound-row';

      const isCustom = window.soundManager.hasCustom(key);
      const isPending = window.soundManager.hasPending(key);
      const isRec = window.soundManager.recordingKey === key;

      row.innerHTML = `
        <div class="sound-label">
          <span>${labels[key]}</span>
          <span class="sound-badge ${isCustom ? 'custom' : ''}">${isPending ? 'Unsaved' : (isCustom ? 'Custom' : 'Default')}</span>
        </div>
        <div class="sound-btns">
          <button class="mini-btn js-test">&#9654; Preview</button>
          <button class="mini-btn js-rec ${isRec ? 'recording' : ''}">${isRec ? '&#9632; Stop' : (isPending || isCustom ? '&#9679; Re-record' : '&#9679; Record')}</button>
          <button class="mini-btn go js-save ${isPending ? '' : 'hidden'}">Save</button>
          <label class="mini-btn">
            &#8593; Upload
            <input type="file" accept="audio/*" hidden class="js-upload" />
          </label>
          <button class="mini-btn js-reset ${isCustom || isPending ? '' : 'hidden'}">Delete</button>
        </div>
      `;

      row.querySelector('.js-test').addEventListener('click', () => {
        window.soundManager.ensureContext();
        window.soundManager.playPreview(key);
      });

      row.querySelector('.js-rec').addEventListener('click', () => {
        if (window.soundManager.recordingKey === key) {
          window.soundManager.stopRecording();
          soundStatus.textContent = 'Processing recording...';
          return;
        }
        soundStatus.textContent = `Recording "${labels[key]}" (max 3s)...`;
        window.soundManager.startRecording(
          key,
          () => {
            soundStatus.textContent = `Ready! Click Preview or Save for "${labels[key]}".`;
            renderSoundRows();
          },
          (err) => {
            soundStatus.textContent = err;
            renderSoundRows();
          }
        );
        renderSoundRows();
      });

      row.querySelector('.js-save').addEventListener('click', async () => {
        const pending = window.soundManager.pendingWav[key];
        if (!pending) return;
        soundStatus.textContent = `Saving "${labels[key]}"...`;
        const localRes = window.soundManager.saveLocalCustom(key, pending.dataUrl, pending.buffer);
        if (!localRes.ok) {
          soundStatus.textContent = localRes.error;
          return;
        }
        try {
          if (window.onlineManager) {
            await window.onlineManager.saveCustomSound(key, pending.bytes);
          }
          soundStatus.textContent = `Saved "${labels[key]}"!`;
        } catch (err) {
          soundStatus.textContent = err.message || `Saved locally (cloud sync failed).`;
        }
        renderSoundRows();
      });

      row.querySelector('.js-upload').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        soundStatus.textContent = `Converting "${labels[key]}"...`;
        window.soundManager.uploadFile(
          key,
          file,
          () => {
            soundStatus.textContent = `Ready! Click Preview or Save for "${labels[key]}".`;
            renderSoundRows();
          },
          (err) => {
            soundStatus.textContent = err;
          }
        );
      });

      row.querySelector('.js-reset').addEventListener('click', async () => {
        window.soundManager.deleteCustom(key);
        try {
          if (window.onlineManager) {
            await window.onlineManager.deleteCustomSound(key);
          }
        } catch (e) {}
        soundStatus.textContent = `Deleted custom "${labels[key]}" sound.`;
        renderSoundRows();
      });

      soundRows.appendChild(row);
    });
  }

  btnSounds.addEventListener('click', () => {
    soundStatus.textContent = '';
    renderSoundRows();
    soundModal.classList.remove('hidden');
  });

  btnCloseSounds.addEventListener('click', () => {
    window.soundManager.stopRecording();
    soundModal.classList.add('hidden');
  });

  // Phaser 3 Scene
  class FightScene extends Phaser.Scene {
    constructor() {
      super('FightScene');
    }

    preload() {
      Object.keys(POSE_META).forEach((key) => {
        this.load.image(key, `assets/${key}.png`);
      });
      if (window.onlineManager && window.onlineManager.charactersMap) {
        Object.values(window.onlineManager.charactersMap).forEach((ch) => {
          if (!ch || !ch.poses) return;
          ['idle', 'punch', 'kick', 'block', 'win'].forEach((pose) => {
            const p = ch.poses[pose];
            const texKey = `${ch.id}_${pose}`;
            if (p && p.url && p.url.startsWith('data:') && !this.textures.exists(texKey)) {
              this.load.image(texKey, p.url);
            }
          });
        });
      }
    }

    create() {
      activeSceneRef = this;
      this.mode = selectedMode;
      this.onlineRole = onlineRole;
      this.isTouch = isTouchDevice();
      if (this.isTouch && this.mode === '2p') this.mode = '1p';

      // Register any pre-decoded custom character textures synchronously
      if (window.onlineManager && window.onlineManager.charactersMap) {
        Object.values(window.onlineManager.charactersMap).forEach((ch) => {
          if (!ch || !ch.poses) return;
          ['idle', 'punch', 'kick', 'block', 'win'].forEach((pose) => {
            const p = ch.poses[pose];
            const texKey = `${ch.id}_${pose}`;
            if (p && p.imgEl && !this.textures.exists(texKey)) {
              this.textures.addImage(texKey, p.imgEl);
            }
          });
        });
      }

      const resolveCharId = (id) => {
        if (!window.onlineManager) return id === 'girl' ? 'girl' : 'boy';
        const c = window.onlineManager.charactersMap[id];
        return (c && c.enabled !== false) ? c.id : 'boy';
      };

      this.p1Name = this.mode === 'online' ? onlineHostName : (this.mode === '1p' ? 'YOU' : 'PLAYER 1');
      this.p2Name = this.mode === 'online' ? onlineGuestName : (this.mode === '1p' ? 'CPU' : 'PLAYER 2');
      this.p1Prefix = resolveCharId(this.mode === 'online' ? onlineHostChar : selectedCharacter);
      const fallbackOpp = this.p1Prefix === 'boy' ? 'girl' : 'boy';
      this.p2Prefix = resolveCharId(this.mode === 'online' ? onlineGuestChar : fallbackOpp);

      this.input.addPointer(3);
      this.roundTime = ROUND_SECONDS;
      this.roundOver = false;
      this.controlsLocked = true;
      this.elapsedMs = 0;
      this.sceneActiveToken = (this.sceneActiveToken || 0) + 1;
      this.time.timeScale = 1;
      this.tweens.timeScale = 1;
      this.ownedTimers = new Set();

      this.matchId = (this.mode === 'online' && window.onlineManager) ? window.onlineManager.matchId : 1;
      this.remoteGuestInput = { m: this.matchId, mv: 0, ps: 0, ks: 0, bl: false };
      this.lastGuestPunchSeq = 0;
      this.lastGuestKickSeq = 0;
      this.guestPunchSeq = 0;
      this.guestKickSeq = 0;
      this.lastSentGuestMove = 0;
      this.lastSentGuestBlock = false;
      this.lastHostPushMs = 0;
      this.pendingHostEvent = null;
      this.eventSeq = 0;
      this.lastEvent = null;
      this.lastProcessedEventSeq = 0;
      this.countdownLabel = '3';
      this.lastGuestCountdownLabel = '';
      this.currentWinnerId = null;
      this.currentWinBanner = '';
      this.currentWinReason = '';
      this.rematchAcceptedLocal = false;
      this.hpBarMaxWidth = 420;
      this.mobileControlsGroup = [];

      window.soundManager.stopAllVoices();
      window.soundManager.preloadAssets();
      if (this.mode === 'online' && window.onlineManager) {
        window.onlineManager.detachMatchListeners();
      }

      this.configureCamera();
      this.drawBoxingRing();
      this.createHUD();
      this.createFighters();
      this.setupInputs();
      if (this.isTouch) {
        this.createMobileControls();
      }
      this.createWinOverlay();
      this.layoutHUDAndControls();

      this.scale.on('resize', this.handleResize, this);

      if (this.mode === 'online' && window.onlineManager) {
        window.onlineManager.attachMatchListener((val) => {
          if (this.onlineRole === 'host') {
            if (val && val.m === this.matchId) {
              this.remoteGuestInput = val;
            }
          } else if (this.onlineRole === 'guest') {
            this.onGuestStateUpdate(val);
          }
        });
        console.log(
          `[Online] Match #${this.matchId} started | Active listeners: ${window.onlineManager.getListenerCount()} | Active timers: ${this.ownedTimers.size}`
        );
      }

      if (this.mode === 'online' && this.onlineRole === 'guest') {
        this.createGuestCountdownText();
      } else {
        this.startCountdown();
      }

      this.events.once('shutdown', () => {
        this.scale.off('resize', this.handleResize, this);
        for (const tid of this.ownedTimers) clearTimeout(tid);
        this.ownedTimers.clear();
        if (this.mode === 'online' && window.onlineManager) {
          window.onlineManager.detachMatchListeners();
        }
        if (activeSceneRef === this) activeSceneRef = null;
        this.time.timeScale = 1;
        this.tweens.timeScale = 1;
        window.soundManager.stopAllVoices();
      });

      if (window.innerHeight > window.innerWidth) {
        this.scene.pause();
      }
    }

    configureCamera() {
      const cam = this.cameras.main;
      const h = Math.max(200, this.scale.height);
      const zoom = h / GAME_HEIGHT;
      cam.setZoom(zoom);
      cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    }

    getVisibleBounds() {
      const cam = this.cameras.main;
      const zoom = cam.zoom || 1;
      const halfW = (this.scale.width / zoom) / 2;
      const halfH = (this.scale.height / zoom) / 2;
      const insets = getSafeInsetsPx();
      return {
        left: GAME_WIDTH / 2 - halfW,
        right: GAME_WIDTH / 2 + halfW,
        top: GAME_HEIGHT / 2 - halfH,
        bottom: GAME_HEIGHT / 2 + halfH,
        safeLeft: insets.left / zoom,
        safeRight: insets.right / zoom,
        safeTop: insets.top / zoom,
        safeBottom: insets.bottom / zoom,
        zoom
      };
    }

    handleResize() {
      this.configureCamera();
      this.layoutHUDAndControls();
      if (this.isTouch) {
        this.rebuildMobileControls();
      }
    }

    createGuestCountdownText() {
      this.guestCountdownText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 40, '3', {
        fontFamily: 'Bungee, Impact, sans-serif',
        fontSize: '110px',
        color: '#ffc51e',
        stroke: '#1b1240',
        strokeThickness: 12
      }).setOrigin(0.5).setDepth(35);
    }

    startCountdown() {
      const steps = ['3', '2', '1'];
      this.countdownLabel = '3';
      const countdownText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 40, '3', {
        fontFamily: 'Bungee, Impact, sans-serif',
        fontSize: '110px',
        color: '#ffc51e',
        stroke: '#1b1240',
        strokeThickness: 12
      }).setOrigin(0.5).setDepth(35);

      let idx = 0;
      const showStep = () => {
        if (idx < steps.length) {
          this.countdownLabel = steps[idx];
          countdownText.setText(steps[idx]);
          countdownText.setScale(1.45);
          countdownText.setAlpha(1);
          this.tweens.add({
            targets: countdownText,
            scale: 1.0,
            duration: 420,
            ease: 'Back.easeOut'
          });
          if (this.mode === 'online' && this.onlineRole === 'host') {
            this.pushHostState(null, true);
          }
          idx += 1;
          this.time.delayedCall(720, showStep);
        } else {
          this.countdownLabel = 'FIGHT!';
          countdownText.setText('FIGHT!');
          countdownText.setColor('#4ade80');
          countdownText.setScale(0.6);
          this.controlsLocked = false;
          window.soundManager.playVoice('start');

          if (this.mode === 'online' && this.onlineRole === 'host') {
            this.pushHostState(null, true);
          }

          this.tweens.add({
            targets: countdownText,
            scale: 1.25,
            alpha: 0,
            duration: 650,
            ease: 'Cubic.easeOut',
            onComplete: () => {
              this.countdownLabel = '';
              countdownText.destroy();
            }
          });
        }
      };

      showStep();
    }

    // Full-bleed arena + ui.html boxing ring (covers ultra-wide screens with no dark side bars)
    drawBoxingRing() {
      const g = this.add.graphics().setDepth(0);

      // Extended night purple arena backdrop (covers any aspect ratio)
      g.fillGradientStyle(0x4a3a8c, 0x4a3a8c, 0x1b1240, 0x1b1240, 1);
      g.fillRect(-500, -100, GAME_WIDTH + 1000, GAME_HEIGHT + 200);

      // Extended blue canvas mat trapezoid
      g.fillStyle(0x3f74d8, 1);
      g.beginPath();
      g.moveTo(140, 415);
      g.lineTo(1140, 415);
      g.lineTo(1480, 680);
      g.lineTo(-200, 680);
      g.closePath();
      g.fillPath();

      // Extended red ring apron
      g.fillStyle(0xe8323f, 1);
      g.fillRect(-500, 680, GAME_WIDTH + 1000, 160);

      // Back ropes + angled side ropes (3 colors: red, cream, blue)
      const ropes = [
        { color: 0xe8323f, backY: 235, frontY: 455 },
        { color: 0xfff6dc, backY: 292, frontY: 535 },
        { color: 0x2367e8, backY: 349, frontY: 615 }
      ];

      ropes.forEach((r) => {
        g.lineStyle(10, r.color, 1);
        g.beginPath();
        g.moveTo(140, r.backY);
        g.lineTo(1140, r.backY);
        g.moveTo(140, r.backY);
        g.lineTo(-10, r.frontY);
        g.moveTo(1140, r.backY);
        g.lineTo(1290, r.frontY);
        g.strokePath();
      });

      // Back corner posts (gold)
      g.lineStyle(24, 0xffc51e, 1);
      g.beginPath();
      g.moveTo(140, 200);
      g.lineTo(140, 415);
      g.moveTo(1140, 200);
      g.lineTo(1140, 415);
      g.strokePath();

      // Front corner posts & low transparent front ropes (never cross characters' faces/bodies)
      const fg = this.add.graphics().setDepth(5);
      fg.lineStyle(24, 0xffc51e, 1);
      fg.beginPath();
      fg.moveTo(-10, 420);
      fg.lineTo(-10, 680);
      fg.moveTo(1290, 420);
      fg.lineTo(1290, 680);
      fg.strokePath();

      const frontRopes = [
        { color: 0xe8323f, y: 590 },
        { color: 0xfff6dc, y: 614 },
        { color: 0x2367e8, y: 638 }
      ];
      frontRopes.forEach((r) => {
        fg.lineStyle(6, r.color, 0.24);
        fg.beginPath();
        fg.moveTo(-10, r.y);
        fg.lineTo(1290, r.y);
        fg.strokePath();
      });
    }

    createHUD() {
      this.p1NameLabel = this.add.text(0, 0, this.p1Name, {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#fff6dc',
        stroke: '#1b1240',
        strokeThickness: 6
      }).setDepth(10);
      this.p1BarBg = this.add.rectangle(0, 0, 420, 32, 0x1b1240).setOrigin(0, 0).setStrokeStyle(4, 0x1b1240).setDepth(10);
      this.p1TrailBar = this.add.rectangle(0, 0, 412, 24, 0xe8323f).setOrigin(0, 0).setDepth(10);
      this.p1HpBar = this.add.rectangle(0, 0, 412, 24, 0xffc51e).setOrigin(0, 0).setDepth(10);

      this.p2NameLabel = this.add.text(0, 0, this.p2Name, {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#fff6dc',
        stroke: '#1b1240',
        strokeThickness: 6
      }).setOrigin(1, 0).setDepth(10);
      this.p2BarBg = this.add.rectangle(0, 0, 420, 32, 0x1b1240).setOrigin(1, 0).setStrokeStyle(4, 0x1b1240).setDepth(10);
      this.p2TrailBar = this.add.rectangle(0, 0, 412, 24, 0xe8323f).setOrigin(1, 0).setDepth(10);
      this.p2HpBar = this.add.rectangle(0, 0, 412, 24, 0xffc51e).setOrigin(1, 0).setDepth(10);

      this.timerCircle = this.add.circle(GAME_WIDTH / 2, 54, 38, 0x1b1240).setStrokeStyle(4, 0xffc51e).setDepth(10);
      this.timerText = this.add.text(GAME_WIDTH / 2, 54, String(ROUND_SECONDS), {
        fontFamily: 'Bungee, Impact, sans-serif',
        fontSize: '32px',
        color: '#ffc51e',
        stroke: '#000000',
        strokeThickness: 4
      }).setOrigin(0.5).setDepth(11);

      this.pingText = this.add.text(GAME_WIDTH / 2, 102, '', {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fff6dc',
        stroke: '#1b1240',
        strokeThickness: 3
      }).setOrigin(0.5).setDepth(11).setVisible(this.mode === 'online');

      this.reconnectBanner = this.add.text(GAME_WIDTH / 2, 128, 'Reconnecting...', {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffc51e',
        backgroundColor: '#1b1240',
        padding: { x: 12, y: 4 }
      }).setOrigin(0.5).setDepth(38).setVisible(false);
    }

    layoutHUDAndControls() {
      const b = this.getVisibleBounds();
      const topY = b.top + b.safeTop + 14;
      const leftX = b.left + b.safeLeft + 24;
      // Leave 76 CSS px on top-right so #btn-fullscreen never overlaps the CPU/P2 bar
      const fsMargin = 76 / b.zoom;
      const rightX = b.right - b.safeRight - fsMargin;

      const timerX = (leftX + rightX) / 2;
      this.timerCircle.setPosition(timerX, topY + 38);
      this.timerText.setPosition(timerX, topY + 38);
      if (this.pingText) this.pingText.setPosition(timerX, topY + 86);
      if (this.reconnectBanner) this.reconnectBanner.setPosition(timerX, topY + 112);

      const barOuterW = Math.max(220, Math.min(440, (rightX - leftX) / 2 - 68));
      this.hpBarMaxWidth = barOuterW - 8;

      this.p1NameLabel.setPosition(leftX, topY);
      this.p1BarBg.setPosition(leftX, topY + 36);
      this.p1BarBg.width = barOuterW;
      this.p1TrailBar.setPosition(leftX + 4, topY + 40);
      this.p1HpBar.setPosition(leftX + 4, topY + 40);

      this.p2NameLabel.setPosition(rightX, topY);
      this.p2BarBg.setPosition(rightX, topY + 36);
      this.p2BarBg.width = barOuterW;
      this.p2TrailBar.setPosition(rightX - 4, topY + 40);
      this.p2HpBar.setPosition(rightX - 4, topY + 40);

      this.updateHealthBars();
    }

    createFighters() {
      const sameChar = this.p1Prefix === this.p2Prefix;
      const hasBlock = (id) => {
        if (window.onlineManager) {
          const ch = window.onlineManager.getCharacter(id);
          return Boolean(ch && ch.poses && ch.poses.block);
        }
        return id === 'boy';
      };

      this.p1 = this.makeFighter({
        id: 'p1',
        prefix: this.p1Prefix,
        x: 390,
        flipX: false,
        hasBlockPose: hasBlock(this.p1Prefix),
        phaseOffset: 0,
        sameCharTint: null
      });

      this.p2 = this.makeFighter({
        id: 'p2',
        prefix: this.p2Prefix,
        x: 890,
        flipX: true,
        hasBlockPose: hasBlock(this.p2Prefix),
        phaseOffset: 1.7,
        sameCharTint: sameChar ? 0xffd166 : null
      });

      this.p1.opponent = this.p2;
      this.p2.opponent = this.p1;
    }

    makeFighter({ id, prefix, x, flipX, hasBlockPose, phaseOffset, sameCharTint }) {
      const sprite = this.add.sprite(x, FLOOR_Y, `${prefix}_idle`);
      sprite.setFlipX(flipX);
      sprite.setDepth(3);
      if (sameCharTint) {
        sprite.setTint(sameCharTint);
      }

      const shadowOuter = this.add.ellipse(x, FLOOR_Y + 4, 210, 36, 0x000000, 0.22).setDepth(1);
      const shadowInner = this.add.ellipse(x, FLOOR_Y + 4, 145, 22, 0x000000, 0.36).setDepth(1);

      const guardRing = this.add.ellipse(x, FLOOR_Y - 210, 130, 235, 0x38bdf8, 0.18)
        .setStrokeStyle(3, 0x7dd3fc, 0.7)
        .setDepth(4)
        .setVisible(false);

      const stars = [];
      for (let i = 0; i < 3; i++) {
        const star = this.add.star(x, FLOOR_Y - 445, 5, 6, 14, 0xffc51e)
          .setStrokeStyle(2, 0x92400e)
          .setDepth(8)
          .setVisible(false);
        stars.push(star);
      }

      const fighter = {
        id,
        prefix,
        sprite,
        shadowOuter,
        shadowInner,
        guardRing,
        stars,
        hasBlockPose,
        sameCharTint: sameCharTint || null,
        phaseOffset,
        baseX: x,
        targetRemoteX: x,
        visualOffsetX: 0,
        hp: 100,
        maxHp: 100,
        state: 'idle',
        stateTimer: 0,
        attackType: null,
        attackPhase: null,
        attackHitChecked: false,
        cooldown: 0,
        knockbackVx: 0,
        moveDir: 0,
        wasMoving: false,
        moveSoundCooldown: 0,
        halfTriggered: false,
        lowTriggered: false,
        consecutiveHitsTaken: 0,
        cpuThinkTimer: 250,
        currentPose: `${prefix}_idle`
      };

      this.applyPose(fighter, `${prefix}_idle`);
      return fighter;
    }

    getPoseMeta(poseKey) {
      if (POSE_META[poseKey] && (!window.onlineManager || !window.onlineManager.charactersMap[poseKey.split('_')[0]])) {
        return { ...POSE_META[poseKey], footOffset: 0 };
      }
      const idx = poseKey.lastIndexOf('_');
      const charId = idx > 0 ? poseKey.slice(0, idx) : 'boy';
      const poseName = idx > 0 ? poseKey.slice(idx + 1) : 'idle';
      const ch = window.onlineManager ? window.onlineManager.getCharacter(charId) : null;
      if (ch && ch.poses) {
        const p = ch.poses[poseName] || ch.poses.idle;
        const idle = ch.poses.idle || p;
        if (p && idle) {
          const baseScale = (432 / idle.height) * (ch.scale || 1.0);
          return {
            w: p.width,
            h: p.height,
            maxY: p.maxY,
            scale: baseScale,
            footOffset: ch.footOffset || 0
          };
        }
      }
      return { ...(POSE_META[poseKey] || POSE_META.boy_idle), footOffset: 0 };
    }

    applyPose(fighter, poseKey) {
      let resolvedKey = poseKey;
      if (!this.textures.exists(resolvedKey)) {
        const fallbackIdle = `${fighter.prefix}_idle`;
        resolvedKey = this.textures.exists(fallbackIdle) ? fallbackIdle : 'boy_idle';
      }
      fighter.currentPose = resolvedKey;
      const meta = this.getPoseMeta(resolvedKey);
      fighter.footOffset = meta.footOffset || 0;
      fighter.sprite.setTexture(resolvedKey);
      fighter.sprite.setOrigin(0.5, (meta.maxY + 1) / meta.h);
      fighter.sprite.setScale(meta.scale);
    }

    setupInputs() {
      const cm = window.controlsManager;
      const k1 = cm.settings.keys.p1;
      const k2 = cm.settings.keys.p2;

      this.keys = this.input.keyboard.addKeys({
        p1Left: cm.toPhaserKeyCode(k1.left),
        p1Right: cm.toPhaserKeyCode(k1.right),
        p1Punch: cm.toPhaserKeyCode(k1.punch),
        p1Kick: cm.toPhaserKeyCode(k1.kick),
        p1Block: cm.toPhaserKeyCode(k1.block),
        p2Left: cm.toPhaserKeyCode(k2.left),
        p2Right: cm.toPhaserKeyCode(k2.right),
        p2Punch: cm.toPhaserKeyCode(k2.punch),
        p2Kick: cm.toPhaserKeyCode(k2.kick),
        p2Block: cm.toPhaserKeyCode(k2.block)
      });

      this.touchState = {
        move: 0,
        punchJustPressed: false,
        kickJustPressed: false,
        blockHeld: false
      };
    }

    rebuildMobileControls() {
      this.mobileControlsGroup.forEach((obj) => obj.destroy());
      this.mobileControlsGroup = [];
      this.createMobileControls();
    }

    createMobileControls() {
      const b = this.getVisibleBounds();
      const touchCfg = window.controlsManager.settings.touch;
      const visW = b.right - b.left - b.safeLeft - b.safeRight;
      const visH = b.bottom - b.top - b.safeTop - b.safeBottom;

      const toWorldPos = (cfg) => {
        const rWorld = cfg.radius / b.zoom;
        const rawX = b.left + b.safeLeft + cfg.x * visW;
        const rawY = b.top + b.safeTop + cfg.y * visH;
        return {
          x: Phaser.Math.Clamp(rawX, b.left + b.safeLeft + rWorld + 8 / b.zoom, b.right - b.safeRight - rWorld - 8 / b.zoom),
          y: Phaser.Math.Clamp(rawY, b.top + b.safeTop + rWorld + 8 / b.zoom, b.bottom - b.safeBottom - rWorld - 8 / b.zoom),
          r: rWorld
        };
      };

      // Semi-transparent ~110px joystick at bottom left
      const joyPos = toWorldPos(touchCfg.joystick);
      const joyBase = this.add.circle(joyPos.x, joyPos.y, joyPos.r, 0x1b1240, 0.48)
        .setStrokeStyle(3 / b.zoom, 0xfff6dc, 0.78)
        .setDepth(20)
        .setInteractive();
      const joyKnob = this.add.circle(joyPos.x, joyPos.y, joyPos.r * 0.42, 0xfff6dc, 0.72)
        .setStrokeStyle(2 / b.zoom, 0x1b1240, 0.85)
        .setDepth(21);
      this.mobileControlsGroup.push(joyBase, joyKnob);

      let joyPointerId = null;

      const updateJoystick = (pointer) => {
        const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const dx = wp.x - joyPos.x;
        const dy = wp.y - joyPos.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, joyPos.r);
        const angle = Math.atan2(dy, dx);
        joyKnob.x = joyPos.x + Math.cos(angle) * clamped;
        joyKnob.y = joyPos.y + Math.sin(angle) * clamped;

        const deadzone = 12 / b.zoom;
        if (dx < -deadzone) this.touchState.move = -1;
        else if (dx > deadzone) this.touchState.move = 1;
        else this.touchState.move = 0;
      };

      joyBase.on('pointerdown', (pointer) => {
        joyPointerId = pointer.id;
        updateJoystick(pointer);
      });

      this.input.on('pointermove', (pointer) => {
        if (pointer.id === joyPointerId) {
          updateJoystick(pointer);
        }
      });

      const releaseJoystick = (pointer) => {
        if (pointer.id === joyPointerId) {
          joyPointerId = null;
          joyKnob.x = joyPos.x;
          joyKnob.y = joyPos.y;
          this.touchState.move = 0;
        }
      };

      this.input.on('pointerup', releaseJoystick);
      this.input.on('pointercancel', releaseJoystick);

      // Action buttons (~68px CSS diameter, grouped in an arc at bottom right, non-overlapping)
      const makeActionBtn = (cfg, label, color, onDown, onUp) => {
        const pos = toWorldPos(cfg);
        const btn = this.add.circle(pos.x, pos.y, pos.r, color, 0.78)
          .setStrokeStyle(3 / b.zoom, 0xfff6dc, 0.92)
          .setDepth(20)
          .setInteractive();
        const txt = this.add.text(pos.x, pos.y, label, {
          fontFamily: 'Baloo 2, sans-serif',
          fontSize: `${Math.round(16 / b.zoom)}px`,
          fontStyle: 'bold',
          color: '#fff6dc',
          stroke: '#1b1240',
          strokeThickness: Math.round(3 / b.zoom)
        }).setOrigin(0.5).setDepth(21);
        this.mobileControlsGroup.push(btn, txt);

        let activePtrId = null;
        btn.on('pointerdown', (pointer) => {
          activePtrId = pointer.id;
          btn.setScale(0.92);
          onDown();
        });
        const release = (pointer) => {
          if (pointer.id === activePtrId) {
            activePtrId = null;
            btn.setScale(1);
            if (onUp) onUp();
          }
        };
        this.input.on('pointerup', release);
        this.input.on('pointercancel', release);
      };

      makeActionBtn(touchCfg.punch, 'PUNCH', 0xe8323f, () => {
        if (!this.controlsLocked) this.touchState.punchJustPressed = true;
      });
      makeActionBtn(touchCfg.kick, 'KICK', 0xf97316, () => {
        if (!this.controlsLocked) this.touchState.kickJustPressed = true;
      });
      makeActionBtn(touchCfg.block, 'BLOCK', 0x2367e8, () => {
        if (!this.controlsLocked) this.touchState.blockHeld = true;
      }, () => {
        this.touchState.blockHeld = false;
      });
    }

    createWinOverlay() {
      this.dimOverlay = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH + 1000, GAME_HEIGHT + 200, 0x0b061d, 0)
        .setDepth(24);

      this.bannerGroup = this.add.container(GAME_WIDTH / 2, -160).setDepth(32).setVisible(false);
      const bannerBg = this.add.rectangle(0, 0, 680, 125, 0x1b1240, 0.96)
        .setStrokeStyle(6, 0xffc51e);
      this.winTitle = this.add.text(0, -14, 'YOU WIN!', {
        fontFamily: 'Bungee, Impact, sans-serif',
        fontSize: '46px',
        color: '#ffc51e',
        stroke: '#000000',
        strokeThickness: 6
      }).setOrigin(0.5);
      this.winReason = this.add.text(0, 34, 'KNOCKOUT!', {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#fff6dc'
      }).setOrigin(0.5);
      this.bannerGroup.add([bannerBg, this.winTitle, this.winReason]);

      this.winButtonsGroup = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT - 86).setDepth(34).setVisible(false);

      this.restartBtn = this.add.rectangle(-105, 0, 190, 54, 0xffc51e)
        .setStrokeStyle(4, 0x1b1240)
        .setInteractive({ useHandCursor: true });
      this.restartTxt = this.add.text(-105, 0, 'REMATCH', {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#1b1240'
      }).setOrigin(0.5);

      const menuBtn = this.add.rectangle(105, 0, 190, 54, 0xfff6dc)
        .setStrokeStyle(4, 0x1b1240)
        .setInteractive({ useHandCursor: true });
      const menuTxt = this.add.text(105, 0, 'MENU', {
        fontFamily: 'Baloo 2, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#1b1240'
      }).setOrigin(0.5);

      this.restartBtn.on('pointerdown', () => {
        if (this.mode === 'online') {
          if (this.rematchAcceptedLocal) return;
          this.rematchAcceptedLocal = true;
          this.restartTxt.setText('WAITING...');
          window.onlineManager.setRematchReady(true);
          return;
        }
        window.soundManager.stopAllVoices();
        this.scene.restart();
      });

      menuBtn.on('pointerdown', () => {
        window.soundManager.stopAllVoices();
        if (this.mode === 'online') {
          leaveOnlineLobby();
        }
        startOverlay.classList.remove('hidden');
      });

      this.winButtonsGroup.add([this.restartBtn, this.restartTxt, menuBtn, menuTxt]);
      resultActions.classList.add('hidden');
      btnRematch.disabled = false;
      btnRematch.textContent = 'REMATCH';
      btnRematch.classList.remove('hidden');
    }

    handleOpponentDisconnect(reasonText) {
      this.roundOver = true;
      this.controlsLocked = true;
      this.time.timeScale = 1;
      this.tweens.timeScale = 1;
      this.dimOverlay.setFillStyle(0x0b061d, 0.65);
      this.winTitle.setText('MATCH ENDED');
      this.winReason.setText(reasonText);
      this.bannerGroup.setPosition(GAME_WIDTH / 2, 160).setVisible(true);
      this.restartBtn.setVisible(false);
      this.restartTxt.setVisible(false);
      this.winButtonsGroup.setVisible(true);
      btnRematch.classList.add('hidden');
      resultActions.classList.remove('hidden');
    }

    isOpponentId(fighterId) {
      if (this.mode !== 'online') return false;
      return this.onlineRole === 'host' ? fighterId === 'p2' : fighterId === 'p1';
    }

    onOnlineMeta(data) {
      if (!data) return;
      if (data.hostName && this.p1Name !== data.hostName) {
        this.p1Name = data.hostName;
        this.p1NameLabel.setText(this.p1Name);
      }
      if (data.guestName && this.p2Name !== data.guestName) {
        this.p2Name = data.guestName;
        this.p2NameLabel.setText(this.p2Name);
      }
    }

    onGuestStateUpdate(s) {
      if (!s || s.m !== this.matchId) return;

      this.controlsLocked = Boolean(s.lk);
      this.timerText.setText(String(s.t));

      if (this.guestCountdownText) {
        if (s.cd !== this.lastGuestCountdownLabel) {
          this.lastGuestCountdownLabel = s.cd;
          if (s.cd === 'FIGHT!') {
            this.guestCountdownText.setText('FIGHT!');
            this.guestCountdownText.setColor('#4ade80');
            window.soundManager.playVoice('start');
            this.tweens.add({
              targets: this.guestCountdownText,
              alpha: 0,
              scale: 1.25,
              duration: 600,
              onComplete: () => {
                if (this.guestCountdownText) this.guestCountdownText.destroy();
                this.guestCountdownText = null;
              }
            });
          } else if (s.cd) {
            this.guestCountdownText.setText(s.cd);
          }
        }
      }

      // Interpolate opponent (p1) from host state
      this.p1.targetRemoteX = s.x1;
      this.p1.hp = s.h1;
      this.p1.state = s.s1;
      this.p1.moveDir = s.d1 || 0;
      this.p1.attackPhase = s.a1 || null;
      if (!this.roundOver && s.p1 && this.p1.currentPose !== s.p1) {
        this.applyPose(this.p1, s.p1);
      }
      this.p1.guardRing.setVisible(this.p1.state === 'block' && !this.p1.hasBlockPose);

      // Guest's own fighter (p2): host is authoritative for HP/hurt/roundOver, gentle drift correction for X
      this.p2.hp = s.h2;
      this.p2.targetRemoteX = s.x2;
      if (s.s2 === 'hurt' && this.p2.state !== 'hurt') {
        this.p2.state = 'hurt';
        this.p2.stateTimer = 180;
        this.p2.sprite.setTint(0xff9999);
      }

      this.updateHealthBars();

      if (s.es && s.es > this.lastProcessedEventSeq && s.ev) {
        this.lastProcessedEventSeq = s.es;
        const ev = s.ev;
        if (ev.type === 'move' && ev.who !== 'p2') {
          window.soundManager.playSfx('move', false);
        } else if (ev.type === 'punch' && ev.who !== 'p2') {
          window.soundManager.playSfx('punch', this.isOpponentId(ev.who));
        } else if (ev.type === 'kick' && ev.who !== 'p2') {
          window.soundManager.playVoice('kick', null, this.isOpponentId(ev.who));
        } else if (ev.type === 'hit') {
          this.cameras.main.shake(ev.blocked ? 80 : 170, ev.blocked ? 0.004 : 0.012);
          this.spawnImpactBurst(ev.x, ev.y, ev.blocked);
          this.spawnComicText(ev.x, ev.y - 40, ev.blocked);
          if (ev.voice) window.soundManager.playVoice(ev.voice, null, this.isOpponentId(ev.who));
        }
      }

      if (s.ro && !this.roundOver) {
        this.triggerWinnerCelebration(s.wid || null, s.wb || 'MATCH OVER', s.wr || '');
      }
    }

    pushHostState(eventObj = null, force = false) {
      if (this.mode !== 'online' || this.onlineRole !== 'host') return;
      if (eventObj) {
        this.eventSeq += 1;
        this.lastEvent = eventObj;
        this.pendingHostEvent = eventObj;
      }

      const now = performance.now();
      // Hard cap: at most 15 writes/sec (68ms minimum interval)
      if (!force && now - this.lastHostPushMs < 68) {
        return;
      }
      this.lastHostPushMs = now;
      this.pendingHostEvent = null;

      window.onlineManager.pushState({
        m: this.matchId,
        x1: Math.round(this.p1.baseX),
        x2: Math.round(this.p2.baseX),
        h1: this.p1.hp,
        h2: this.p2.hp,
        s1: this.p1.state,
        s2: this.p2.state,
        p1: this.p1.currentPose,
        p2: this.p2.currentPose,
        d1: this.p1.moveDir,
        d2: this.p2.moveDir,
        a1: this.p1.attackPhase,
        a2: this.p2.attackPhase,
        t: Math.ceil(this.roundTime),
        lk: this.controlsLocked,
        cd: this.countdownLabel,
        ro: this.roundOver,
        wid: this.currentWinnerId,
        wb: this.currentWinBanner,
        wr: this.currentWinReason,
        es: this.eventSeq,
        ev: this.lastEvent
      });
    }

    update(time, delta) {
      this.elapsedMs += delta;

      if (this.mode === 'online' && this.pingText && window.onlineManager) {
        const ms = window.onlineManager.pingMs;
        this.pingText.setText(ms !== null ? `Ping: ${ms} ms` : 'Ping: --');
        if (!this.lastRateLogMs || this.elapsedMs - this.lastRateLogMs >= 2000) {
          this.lastRateLogMs = this.elapsedMs;
          console.log(
            `[Online] Match #${this.matchId} | Writes/sec: ${window.onlineManager.getWriteRatePerSec()} | Active listeners: ${window.onlineManager.getListenerCount()} | Active timers: ${this.ownedTimers.size}`
          );
        }
      }

      if (this.roundOver) {
        return;
      }

      if (this.mode === 'online' && this.onlineRole === 'guest') {
        this.updateGuestClient(delta);
        return;
      }

      if (this.controlsLocked) {
        this.animateFighter(this.p1, delta);
        this.animateFighter(this.p2, delta);
        return;
      }

      this.roundTime = Math.max(0, this.roundTime - delta / 1000);
      this.timerText.setText(String(Math.ceil(this.roundTime)));
      if (this.roundTime <= 0) {
        this.endRoundByTime();
        return;
      }

      this.handlePlayer1Input();

      if (this.mode === '2p') {
        this.handlePlayer2Input();
      } else if (this.mode === 'online') {
        this.handleRemoteGuestInput();
      } else {
        this.updateCPU(delta);
      }

      this.touchState.punchJustPressed = false;
      this.touchState.kickJustPressed = false;

      this.updateFighter(this.p1, delta);
      this.updateFighter(this.p2, delta);

      this.enforceSpacing();

      this.animateFighter(this.p1, delta);
      this.animateFighter(this.p2, delta);

      if (this.mode === 'online' && this.onlineRole === 'host') {
        this.pushHostState();
      }
    }

    updateGuestClient(delta) {
      // Interpolate opponent (p1) smoothly
      const lerp = Math.min(1, delta * 0.025);
      this.p1.baseX = Phaser.Math.Linear(this.p1.baseX, this.p1.targetRemoteX, lerp);

      if (!this.controlsLocked && this.p2.state !== 'hurt' && this.p2.state !== 'win') {
        // Immediate local 60fps prediction for Guest's own fighter (p2)
        const moveDir = Phaser.Math.Clamp(
          (this.keys.p1Left.isDown ? -1 : 0) +
          (this.keys.p1Right.isDown ? 1 : 0) +
          this.touchState.move,
          -1,
          1
        );
        const punchPressed =
          Phaser.Input.Keyboard.JustDown(this.keys.p1Punch) ||
          this.touchState.punchJustPressed;
        const kickPressed =
          Phaser.Input.Keyboard.JustDown(this.keys.p1Kick) ||
          this.touchState.kickJustPressed;
        const blockHeld = this.keys.p1Block.isDown || this.touchState.blockHeld;

        this.touchState.punchJustPressed = false;
        this.touchState.kickJustPressed = false;

        this.applyFighterControls(this.p2, moveDir, punchPressed, kickPressed, blockHeld);

        // Send guestInput ONLY when it changes
        let changed = false;
        if (punchPressed) {
          this.guestPunchSeq += 1;
          changed = true;
        }
        if (kickPressed) {
          this.guestKickSeq += 1;
          changed = true;
        }
        if (moveDir !== this.lastSentGuestMove || blockHeld !== this.lastSentGuestBlock) {
          changed = true;
        }

        if (changed) {
          this.lastSentGuestMove = moveDir;
          this.lastSentGuestBlock = blockHeld;
          window.onlineManager.pushGuestInput({
            m: this.matchId,
            mv: moveDir,
            ps: this.guestPunchSeq,
            ks: this.guestKickSeq,
            bl: blockHeld
          });
        }
      }

      // Advance guest local attack/hurt timers & smooth drift reconciliation with host
      this.updateFighter(this.p2, delta, true);
      if (Math.abs(this.p2.baseX - this.p2.targetRemoteX) > 22) {
        this.p2.baseX = Phaser.Math.Linear(this.p2.baseX, this.p2.targetRemoteX, Math.min(1, delta * 0.012));
      }
      this.enforceSpacing();

      // Update stars for p1 (p2 handled in updateFighter)
      const showP1Stars = this.p1.hp > 0 && this.p1.hp < 30;
      this.p1.stars.forEach((star, idx) => {
        star.setVisible(showP1Stars);
        if (showP1Stars) {
          const angle = this.elapsedMs * 0.006 + (idx * Math.PI * 2) / 3;
          star.x = this.p1.baseX + Math.cos(angle) * 44;
          star.y = FLOOR_Y - 445 + Math.sin(angle) * 12;
          star.rotation += 0.08;
        }
      });

      this.animateFighter(this.p1, delta);
      this.animateFighter(this.p2, delta);
    }

    handleRemoteGuestInput() {
      const f = this.p2;
      if (f.state === 'hurt' || f.state === 'win') return;

      const inp = this.remoteGuestInput || {};
      if (inp.m !== this.matchId) return;

      const moveDir = Phaser.Math.Clamp(Number(inp.mv) || 0, -1, 1);
      let punch = false;
      let kick = false;
      if (inp.ps && inp.ps > this.lastGuestPunchSeq) {
        this.lastGuestPunchSeq = inp.ps;
        punch = true;
      }
      if (inp.ks && inp.ks > this.lastGuestKickSeq) {
        this.lastGuestKickSeq = inp.ks;
        kick = true;
      }
      this.applyFighterControls(f, moveDir, punch, kick, Boolean(inp.bl));
    }

    handlePlayer1Input() {
      const f = this.p1;
      if (f.state === 'hurt' || f.state === 'win') return;

      const moveDir =
        (this.keys.p1Left.isDown ? -1 : 0) +
        (this.keys.p1Right.isDown ? 1 : 0) +
        this.touchState.move;
      const clampedMove = Phaser.Math.Clamp(moveDir, -1, 1);

      const punchPressed = Phaser.Input.Keyboard.JustDown(this.keys.p1Punch) || this.touchState.punchJustPressed;
      const kickPressed = Phaser.Input.Keyboard.JustDown(this.keys.p1Kick) || this.touchState.kickJustPressed;
      const blockHeld = this.keys.p1Block.isDown || this.touchState.blockHeld;

      this.applyFighterControls(f, clampedMove, punchPressed, kickPressed, blockHeld);
    }

    handlePlayer2Input() {
      const f = this.p2;
      if (f.state === 'hurt' || f.state === 'win') return;

      const moveDir = (this.keys.p2Left.isDown ? -1 : 0) + (this.keys.p2Right.isDown ? 1 : 0);
      const punchPressed = Phaser.Input.Keyboard.JustDown(this.keys.p2Punch);
      const kickPressed = Phaser.Input.Keyboard.JustDown(this.keys.p2Kick);
      const blockHeld = this.keys.p2Block.isDown;

      this.applyFighterControls(f, moveDir, punchPressed, kickPressed, blockHeld);
    }

    updateCPU(delta) {
      const cpu = this.p2;
      const target = this.p1;
      if (cpu.state === 'hurt' || cpu.state === 'win') return;

      const dist = Math.abs(cpu.baseX - target.baseX);
      let moveDir = 0;
      let punch = false;
      let kick = false;
      let block = false;

      cpu.cpuThinkTimer -= delta;

      if (dist > 195) {
        moveDir = cpu.baseX > target.baseX ? -1 : 1;
      } else if (dist < 130) {
        moveDir = cpu.baseX > target.baseX ? 1 : -1;
      }

      if (cpu.cpuThinkTimer <= 0) {
        cpu.cpuThinkTimer = Phaser.Math.Between(420, 780);
        if (target.state === 'attack' && dist < 220 && Math.random() < 0.45) {
          block = true;
        } else if (dist <= 205 && Math.random() < 0.72) {
          if (Math.random() < 0.6) punch = true;
          else kick = true;
        }
      }

      this.applyFighterControls(cpu, moveDir, punch, kick, block);
    }

    applyFighterControls(f, moveDir, punch, kick, block) {
      if (f.state === 'attack') {
        f.moveDir = 0;
        f.wasMoving = false;
        return;
      }

      if (block) {
        f.moveDir = 0;
        f.wasMoving = false;
        if (f.state !== 'block') {
          f.state = 'block';
          this.applyPose(f, f.hasBlockPose ? `${f.prefix}_block` : `${f.prefix}_idle`);
        }
        f.guardRing.setVisible(!f.hasBlockPose);
        return;
      } else {
        f.guardRing.setVisible(false);
      }

      if (punch && f.cooldown <= 0) {
        f.moveDir = 0;
        f.wasMoving = false;
        this.startAttack(f, 'punch');
        return;
      }

      if (kick && f.cooldown <= 0) {
        f.moveDir = 0;
        f.wasMoving = false;
        this.startAttack(f, 'kick');
        return;
      }

      if (moveDir !== 0) {
        if (!f.wasMoving && f.moveSoundCooldown <= 0) {
          window.soundManager.playSfx('move');
          f.moveSoundCooldown = 300;
          if (this.mode === 'online' && this.onlineRole === 'host') {
            this.pushHostState({ type: 'move', who: f.id });
          }
        }
        f.wasMoving = true;
        f.moveDir = moveDir;
        f.state = 'move';
        f.baseX += moveDir * 5.4;
        if (f.currentPose !== `${f.prefix}_idle`) {
          this.applyPose(f, `${f.prefix}_idle`);
        }
      } else {
        f.wasMoving = false;
        f.moveDir = 0;
        if (f.state !== 'idle') {
          f.state = 'idle';
          this.applyPose(f, `${f.prefix}_idle`);
        }
      }
    }

    startAttack(f, type) {
      f.state = 'attack';
      f.attackType = type;
      f.attackPhase = 'windup';
      f.attackHitChecked = false;
      f.stateTimer = type === 'punch' ? 320 : 420;
      f.cooldown = type === 'punch' ? 350 : 470;
      this.applyPose(f, `${f.prefix}_idle`);
    }

    updateFighter(f, delta, isGuestPrediction = false) {
      if (f.cooldown > 0) f.cooldown -= delta;
      if (f.moveSoundCooldown > 0) f.moveSoundCooldown -= delta;

      if (Math.abs(f.knockbackVx) > 0.2) {
        f.baseX += f.knockbackVx * (delta / 16.67);
        f.knockbackVx *= 0.82;
      } else {
        f.knockbackVx = 0;
      }

      f.baseX = Phaser.Math.Clamp(f.baseX, LEFT_WALL, RIGHT_WALL);

      if (f.state === 'attack') {
        f.stateTimer -= delta;
        const windupCutoff = f.attackType === 'punch' ? 245 : 320;
        const recoverCutoff = f.attackType === 'punch' ? 105 : 130;

        if (f.attackPhase === 'windup' && f.stateTimer <= windupCutoff) {
          f.attackPhase = 'active';
          this.applyPose(f, `${f.prefix}_${f.attackType}`);
          if (f.attackType === 'punch') {
            window.soundManager.playSfx('punch', this.isOpponentId(f.id));
            if (!isGuestPrediction && this.mode === 'online' && this.onlineRole === 'host') {
              this.pushHostState({ type: 'punch', who: f.id });
            }
          } else {
            window.soundManager.playVoice('kick', null, this.isOpponentId(f.id));
            if (!isGuestPrediction && this.mode === 'online' && this.onlineRole === 'host') {
              this.pushHostState({ type: 'kick', who: f.id });
            }
          }
          if (!isGuestPrediction && !f.attackHitChecked) {
            f.attackHitChecked = true;
            this.checkHit(f, f.opponent, f.attackType);
          }
        } else if (f.attackPhase === 'active' && f.stateTimer <= recoverCutoff) {
          f.attackPhase = 'recover';
        }

        if (f.stateTimer <= 0) {
          f.state = 'idle';
          f.attackPhase = null;
          this.applyPose(f, `${f.prefix}_idle`);
        }
      } else if (f.state === 'hurt') {
        f.stateTimer -= delta;
        if (f.stateTimer <= 0) {
          f.state = 'idle';
          if (f.sameCharTint) f.sprite.setTint(f.sameCharTint);
          else f.sprite.clearTint();
          this.applyPose(f, `${f.prefix}_idle`);
        }
      }

      const showStars = f.hp > 0 && f.hp < 30;
      f.stars.forEach((star, idx) => {
        star.setVisible(showStars);
        if (showStars) {
          const angle = this.elapsedMs * 0.006 + (idx * Math.PI * 2) / 3;
          star.x = f.baseX + Math.cos(angle) * 44;
          star.y = FLOOR_Y - 445 + Math.sin(angle) * 12;
          star.rotation += 0.08;
        }
      });
    }

    animateFighter(f, delta) {
      const meta = this.getPoseMeta(f.currentPose);
      const baseFloorY = FLOOR_Y + (f.footOffset || 0);
      const facing = f.sprite.flipX ? -1 : 1;
      let targetOffsetX = 0;
      let targetY = baseFloorY;
      let targetAngle = 0;
      let scaleYFactor = 1;
      let shadowScale = 1;

      if (f.state === 'idle') {
        const breath = Math.sin(this.elapsedMs * 0.0045 + f.phaseOffset);
        scaleYFactor = 1 + breath * 0.012;
        targetOffsetX = breath * 1.5;
        shadowScale = 1 - breath * 0.02;
      } else if (f.state === 'move') {
        const step = Math.abs(Math.sin(this.elapsedMs * 0.015 + f.phaseOffset));
        targetY = baseFloorY - step * 8;
        targetAngle = f.moveDir * 2.2;
        shadowScale = 1 - step * 0.1;
      } else if (f.state === 'attack') {
        if (f.attackPhase === 'windup') {
          targetOffsetX = -facing * 10;
          targetAngle = -facing * 3.2;
        } else if (f.attackPhase === 'active') {
          targetOffsetX = facing * 14;
          targetAngle = facing * 2.5;
          scaleYFactor = 1.01;
        } else {
          targetOffsetX = facing * 4;
          targetAngle = facing * 0.8;
        }
      } else if (f.state === 'block') {
        scaleYFactor = 0.98;
        targetAngle = -facing * 1.5;
      } else if (f.state === 'hurt') {
        targetAngle = -facing * 6.5;
        targetOffsetX = -facing * 6;
      }

      const lerp = Math.min(1, delta * 0.025);
      f.visualOffsetX = Phaser.Math.Linear(f.visualOffsetX, targetOffsetX, lerp);
      f.sprite.x = f.baseX + f.visualOffsetX;
      f.sprite.y = Phaser.Math.Linear(f.sprite.y, targetY, lerp * 1.2);
      f.sprite.angle = Phaser.Math.Linear(f.sprite.angle, targetAngle, lerp);
      f.sprite.setScale(meta.scale, meta.scale * scaleYFactor);

      f.shadowOuter.x = f.sprite.x;
      f.shadowInner.x = f.sprite.x;
      f.shadowOuter.setScale(shadowScale);
      f.shadowInner.setScale(shadowScale);
      f.guardRing.x = f.sprite.x;
    }

    enforceSpacing() {
      const dx = this.p2.baseX - this.p1.baseX;
      if (Math.abs(dx) < MIN_SEPARATION) {
        const push = (MIN_SEPARATION - Math.abs(dx)) / 2;
        if (dx >= 0) {
          this.p1.baseX = Math.max(LEFT_WALL, this.p1.baseX - push);
          this.p2.baseX = Math.min(RIGHT_WALL, this.p2.baseX + push);
        } else {
          this.p1.baseX = Math.min(RIGHT_WALL, this.p1.baseX + push);
          this.p2.baseX = Math.max(LEFT_WALL, this.p2.baseX - push);
        }
      }
    }

    checkHit(attacker, defender, type) {
      const range = type === 'punch' ? 195 : 225;
      const dist = Math.abs(attacker.baseX - defender.baseX);
      if (dist > range) return;

      const baseDamage = type === 'punch' ? 9 : 14;
      const blocked = defender.state === 'block';
      const damage = blocked ? Math.max(1, Math.round(baseDamage * 0.2)) : baseDamage;

      defender.hp = Math.max(0, defender.hp - damage);
      this.updateHealthBars();

      const dir = defender.baseX >= attacker.baseX ? 1 : -1;
      const kb = (type === 'punch' ? 14 : 20) * (blocked ? 0.45 : 1);
      defender.knockbackVx = dir * kb;

      const hitX = (attacker.baseX + defender.baseX) / 2;
      const hitY = type === 'punch' ? FLOOR_Y - 260 : FLOOR_Y - 200;

      this.cameras.main.shake(blocked ? 80 : 170, blocked ? 0.004 : 0.012);
      this.spawnImpactBurst(hitX, hitY, blocked);
      this.spawnComicText(hitX, hitY - 40, blocked);

      let voiceKey = null;
      if (!blocked && defender.hp > 0) {
        defender.state = 'hurt';
        defender.stateTimer = 180;
        defender.sprite.setTint(0xff9999);

        attacker.consecutiveHitsTaken = 0;
        defender.consecutiveHitsTaken += 1;

        if (defender.hp <= 10 && !defender.lowTriggered) {
          defender.lowTriggered = true;
          voiceKey = 'low';
        } else if (defender.hp <= 50 && !defender.halfTriggered) {
          defender.halfTriggered = true;
          voiceKey = 'half';
        } else if (defender.consecutiveHitsTaken >= 3) {
          defender.consecutiveHitsTaken = 0;
          voiceKey = 'combo';
        } else {
          voiceKey = 'hit';
        }
        window.soundManager.playVoice(voiceKey, null, this.isOpponentId(attacker.id));
      } else if (blocked && defender.hp > 0) {
        voiceKey = 'hit';
        window.soundManager.playVoice('hit', null, this.isOpponentId(attacker.id));
      }

      if (this.mode === 'online' && this.onlineRole === 'host') {
        this.pushHostState({
          type: 'hit',
          who: attacker.id,
          x: Math.round(hitX),
          y: Math.round(hitY),
          blocked,
          voice: voiceKey
        });
      }

      if (defender.hp <= 0) {
        this.endRoundByKO(attacker, defender);
      }
    }

    spawnImpactBurst(x, y, blocked) {
      const color = blocked ? 0x38bdf8 : 0xffc51e;
      const burst = this.add.star(x, y, 8, 18, 48, color, 0.95)
        .setStrokeStyle(3, 0xfff6dc)
        .setDepth(15)
        .setScale(0.3);

      this.tweens.add({
        targets: burst,
        scale: 1.25,
        alpha: 0,
        angle: 45,
        duration: 210,
        ease: 'Cubic.easeOut',
        onComplete: () => burst.destroy()
      });

      for (let i = 0; i < 6; i++) {
        const spark = this.add.circle(x, y, 5, blocked ? 0x7dd3fc : 0xe8323f).setDepth(15);
        const angle = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
        this.tweens.add({
          targets: spark,
          x: x + Math.cos(angle) * 65,
          y: y + Math.sin(angle) * 65,
          alpha: 0,
          scale: 0.2,
          duration: 240,
          onComplete: () => spark.destroy()
        });
      }
    }

    spawnComicText(x, y, blocked) {
      const words = ['POW!', 'BAM!', 'WHAM!', 'KAPOW!', 'SMACK!'];
      const text = blocked ? 'BLOCKED!' : words[Math.floor(Math.random() * words.length)];
      const color = blocked ? '#7dd3fc' : '#ffc51e';

      const label = this.add.text(x, y, text, {
        fontFamily: 'Bungee, Impact, sans-serif',
        fontSize: blocked ? '26px' : '34px',
        color,
        stroke: '#1b1240',
        strokeThickness: 7
      }).setOrigin(0.5).setDepth(16).setScale(0.4);

      this.tweens.add({
        targets: label,
        y: y - 55,
        scale: 1.15,
        alpha: 0,
        duration: 480,
        ease: 'Back.easeOut',
        onComplete: () => label.destroy()
      });
    }

    updateHealthBars() {
      const p1W = (this.p1.hp / this.p1.maxHp) * this.hpBarMaxWidth;
      const p2W = (this.p2.hp / this.p2.maxHp) * this.hpBarMaxWidth;

      this.p1HpBar.width = p1W;
      this.p2HpBar.width = p2W;

      this.tweens.add({ targets: this.p1TrailBar, width: p1W, duration: 350, ease: 'Sine.easeOut' });
      this.tweens.add({ targets: this.p2TrailBar, width: p2W, duration: 350, ease: 'Sine.easeOut' });
    }

    getBannerForWinner(winnerId) {
      if (winnerId === 'p1') {
        if (this.mode === '1p') return 'YOU WIN!';
        return `${this.p1Name} WINS!`;
      }
      if (winnerId === 'p2') {
        if (this.mode === '1p') return 'CPU WINS!';
        return `${this.p2Name} WINS!`;
      }
      return 'DRAW!';
    }

    endRoundByKO(winner) {
      const banner = this.getBannerForWinner(winner.id);
      this.triggerWinnerCelebration(winner.id, banner, 'KNOCKOUT!');
    }

    endRoundByTime() {
      let winnerId = null;
      if (this.p1.hp > this.p2.hp) winnerId = 'p1';
      else if (this.p2.hp > this.p1.hp) winnerId = 'p2';
      const banner = this.getBannerForWinner(winnerId);
      this.triggerWinnerCelebration(winnerId, banner, 'TIME UP!');
    }

    triggerWinnerCelebration(winnerId, bannerText, reasonText) {
      if (this.roundOver) return;
      this.roundOver = true;
      this.controlsLocked = true;
      this.currentWinnerId = winnerId;
      this.currentWinBanner = bannerText;
      this.currentWinReason = reasonText;

      if (this.mode === 'online' && this.onlineRole === 'host') {
        this.pushHostState(null, true);
      }

      if (this.mode === '1p' && window.onlineManager && window.onlineManager.profile) {
        if (winnerId === 'p1') window.onlineManager.recordMatchResult(true);
        else if (winnerId === 'p2') window.onlineManager.recordMatchResult(false);
      } else if (this.mode === 'online' && window.onlineManager && window.onlineManager.profile) {
        if (winnerId === 'p1') window.onlineManager.recordMatchResult(this.onlineRole === 'host');
        else if (winnerId === 'p2') window.onlineManager.recordMatchResult(this.onlineRole === 'guest');
      }

      const reduced = prefersReducedMotion();
      const token = this.sceneActiveToken;

      const startCelebration = () => {
        if (this.sceneActiveToken !== token) return;
        this.time.timeScale = 1;
        this.tweens.timeScale = 1;

        window.soundManager.playVoice('lose', () => {
          if (this.sceneActiveToken === token) {
            window.soundManager.playVoice('win', null, this.isOpponentId(winnerId));
          }
        });

        if (reduced) {
          this.dimOverlay.setFillStyle(0x0b061d, 0.58);
        } else {
          this.dimOverlay.setFillStyle(0x0b061d, 1).setAlpha(0);
          this.tweens.add({ targets: this.dimOverlay, alpha: 0.58, duration: 400 });
        }

        const winner = winnerId === 'p1' ? this.p1 : (winnerId === 'p2' ? this.p2 : null);
        const loser = winnerId === 'p1' ? this.p2 : (winnerId === 'p2' ? this.p1 : null);

        if (loser) {
          loser.stars.forEach((s) => s.setVisible(false));
          loser.guardRing.setVisible(false);
          loser.sprite.clearTint();
          loser.sprite.angle = 0;
          this.applyPose(loser, `${loser.prefix}_idle`);
          const sideX = loser.id === 'p1' ? 240 : 1040;
          loser.sprite.setDepth(25);
          if (reduced) {
            loser.sprite.setPosition(sideX, FLOOR_Y).setAlpha(0.35);
            loser.shadowOuter.setX(sideX).setAlpha(0.15);
            loser.shadowInner.setX(sideX).setAlpha(0.2);
          } else {
            this.tweens.add({
              targets: [loser.sprite, loser.shadowOuter, loser.shadowInner],
              x: sideX,
              alpha: 0.35,
              duration: 500,
              ease: 'Sine.easeOut'
            });
          }
        }

        if (winner) {
          winner.stars.forEach((s) => s.setVisible(false));
          winner.guardRing.setVisible(false);
          winner.sprite.clearTint();
          winner.sprite.angle = 0;
          this.applyPose(winner, `${winner.prefix}_win`);

          const winMeta = POSE_META[`${winner.prefix}_win`];
          const bigScale = winMeta.scale * 1.1;
          winner.sprite.setDepth(28);
          winner.shadowOuter.setDepth(26);
          winner.shadowInner.setDepth(26);

          const glow = this.add.circle(GAME_WIDTH / 2, FLOOR_Y - 210, 185, 0xffc51e, 0.24).setDepth(26);
          const glowCore = this.add.circle(GAME_WIDTH / 2, FLOOR_Y - 210, 115, 0xfff6dc, 0.2).setDepth(26);
          if (!reduced) {
            this.tweens.add({
              targets: [glow, glowCore],
              scale: 1.14,
              alpha: 0.34,
              duration: 850,
              yoyo: true,
              repeat: -1
            });
          }

          const spotLeft = this.add.triangle(320, 0, 0, 0, -140, GAME_HEIGHT, 140, GAME_HEIGHT, 0xffc51e, 0.12).setDepth(25);
          const spotRight = this.add.triangle(960, 0, 0, 0, -140, GAME_HEIGHT, 140, GAME_HEIGHT, 0xfff6dc, 0.12).setDepth(25);
          if (!reduced) {
            this.tweens.add({ targets: spotLeft, x: 640, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
            this.tweens.add({ targets: spotRight, x: 640, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
          } else {
            spotLeft.x = 580;
            spotRight.x = 700;
          }

          if (!reduced) {
            this.spawnConfetti();
          }

          if (reduced) {
            winner.sprite.setPosition(GAME_WIDTH / 2, FLOOR_Y).setScale(bigScale);
            winner.shadowOuter.setX(GAME_WIDTH / 2);
            winner.shadowInner.setX(GAME_WIDTH / 2);
          } else {
            this.tweens.add({
              targets: [winner.sprite, winner.shadowOuter, winner.shadowInner],
              x: GAME_WIDTH / 2,
              duration: 450,
              ease: 'Cubic.easeOut'
            });
            this.tweens.add({
              targets: winner.sprite,
              scaleX: bigScale,
              scaleY: bigScale,
              duration: 450,
              ease: 'Back.easeOut',
              onComplete: () => {
                if (this.sceneActiveToken !== token) return;
                this.doHappyJumps(winner, bigScale, 3);
              }
            });
          }
        }

        this.winTitle.setText(bannerText);
        this.winReason.setText(reasonText);
        this.bannerGroup.setVisible(true);
        if (reduced) {
          this.bannerGroup.setPosition(GAME_WIDTH / 2, 145);
        } else {
          this.bannerGroup.setY(-140);
          this.tweens.add({
            targets: this.bannerGroup,
            y: 145,
            duration: 620,
            ease: 'Bounce.easeOut'
          });
        }

        const btnTid = setTimeout(() => {
          this.ownedTimers.delete(btnTid);
          if (this.sceneActiveToken !== token) return;
          resultActions.classList.remove('hidden');
        }, 2000);
        this.ownedTimers.add(btnTid);
      };

      if (reduced) {
        startCelebration();
      } else {
        this.time.timeScale = 0.35;
        this.tweens.timeScale = 0.35;
        const slowTid = setTimeout(() => {
          this.ownedTimers.delete(slowTid);
          startCelebration();
        }, 480);
        this.ownedTimers.add(slowTid);
      }
    }

    doHappyJumps(winner, bigScale, remaining) {
      if (remaining <= 0 || !this.scene.isActive()) return;
      this.tweens.add({
        targets: winner.sprite,
        y: FLOOR_Y - 58,
        duration: 190,
        ease: 'Quad.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: winner.sprite,
            y: FLOOR_Y,
            duration: 180,
            ease: 'Quad.easeIn',
            onComplete: () => {
              this.tweens.add({
                targets: winner.sprite,
                scaleX: bigScale * 1.03,
                scaleY: bigScale * 0.94,
                duration: 75,
                yoyo: true,
                onComplete: () => {
                  this.doHappyJumps(winner, bigScale, remaining - 1);
                }
              });
            }
          });
        }
      });
    }

    spawnConfetti() {
      const colors = [0xffc51e, 0xe8323f, 0x2367e8, 0xfff6dc, 0x4ade80];
      for (let i = 0; i < 45; i++) {
        const cx = Phaser.Math.Between(100, GAME_WIDTH - 100);
        const cy = Phaser.Math.Between(-180, -20);
        const piece = this.add.rectangle(
          cx,
          cy,
          Phaser.Math.Between(8, 14),
          Phaser.Math.Between(12, 20),
          colors[i % colors.length]
        ).setDepth(29);

        this.tweens.add({
          targets: piece,
          y: GAME_HEIGHT + 40,
          x: cx + Phaser.Math.Between(-110, 110),
          angle: Phaser.Math.Between(180, 540),
          duration: Phaser.Math.Between(1900, 3400),
          delay: Phaser.Math.Between(0, 700),
          repeat: -1
        });
      }
    }
  }

  async function startOrRestartGame() {
    window.soundManager.ensureContext();
    window.soundManager.preloadAssets();
    requestFullscreenAndLandscape();

    if (window.onlineManager) {
      const needed = selectedMode === 'online'
        ? [onlineHostChar, onlineGuestChar]
        : [selectedCharacter, selectedCharacter === 'boy' ? 'girl' : 'boy'];
      await window.onlineManager.ensureCharactersReady(needed);
    }

    startOverlay.classList.add('hidden');

    const w = gameContainer.clientWidth || window.innerWidth;
    const h = gameContainer.clientHeight || window.innerHeight;

    if (!phaserGame) {
      phaserGame = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game-container',
        width: w,
        height: h,
        backgroundColor: '#1b1240',
        scale: {
          mode: Phaser.Scale.RESIZE,
          autoCenter: Phaser.Scale.NO_CENTER
        },
        scene: [FightScene]
      });
    } else {
      phaserGame.scale.resize(w, h);
      const scene = phaserGame.scene.getScene('FightScene');
      if (scene) scene.scene.restart();
    }
  }

  btnRematch.addEventListener('click', () => {
    const scene = activeSceneRef;
    if (!scene) return;
    if (scene.mode === 'online') {
      if (scene.rematchAcceptedLocal) return;
      scene.rematchAcceptedLocal = true;
      btnRematch.disabled = true;
      btnRematch.textContent = 'WAITING...';
      window.onlineManager.setRematchReady(true);
      return;
    }
    resultActions.classList.add('hidden');
    window.soundManager.stopAllVoices();
    scene.scene.restart();
  });

  btnResultMenu.addEventListener('click', () => {
    resultActions.classList.add('hidden');
    window.soundManager.stopAllVoices();
    if (activeSceneRef && activeSceneRef.mode === 'online') {
      leaveOnlineLobby();
    }
    startOverlay.classList.remove('hidden');
  });

  btnStart.addEventListener('click', () => {
    renderCharacterSelectGrid();
    characterModal.classList.remove('hidden');
  });

  btnCloseCharacter.addEventListener('click', () => {
    characterModal.classList.remove('hidden');
  });

  btnCharConfirm.addEventListener('click', () => {
    characterModal.classList.add('hidden');
    startOrRestartGame();
  });

  // Profile & Onboarding Handlers
  btnOpenProfile.addEventListener('click', () => {
    profileStatus.textContent = '';
    if (window.onlineManager && window.onlineManager.profile) {
      refreshProfileUI(window.onlineManager.profile);
    }
    profileModal.classList.remove('hidden');
  });

  btnCloseProfile.addEventListener('click', () => {
    profileModal.classList.add('hidden');
  });

  btnCopyId.addEventListener('click', async () => {
    const idText = profileIdVal.textContent;
    try {
      await navigator.clipboard.writeText(idText);
      profileStatus.textContent = `Copied "${idText}" to clipboard!`;
    } catch (e) {
      profileStatus.textContent = `Your Player ID is: ${idText}`;
    }
  });

  btnSaveRename.addEventListener('click', async () => {
    if (!window.onlineManager) return;
    profileStatus.textContent = 'Saving name...';
    try {
      await window.onlineManager.renameProfile(inputProfileRename.value);
      profileStatus.textContent = 'Username updated!';
    } catch (err) {
      profileStatus.textContent = err.message || 'Failed to update name.';
    }
  });

  btnOnboardSave.addEventListener('click', async () => {
    if (!window.onlineManager) return;
    onboardStatus.textContent = 'Creating profile...';
    try {
      const profile = await window.onlineManager.createProfile(inputOnboardName.value, selectedCharacter);
      refreshProfileUI(profile);
      onboardingModal.classList.add('hidden');
    } catch (err) {
      onboardStatus.textContent = err.message || 'Failed to create profile.';
    }
  });

  async function handleGoogleAuth(statusEl, closeOnboarding = false) {
    if (!window.onlineManager) return;
    statusEl.textContent = 'Signing in with Google...';
    try {
      const res = await window.onlineManager.signInWithGoogle();
      if (res.profile) {
        refreshProfileUI(res.profile);
        statusEl.textContent = res.restored ? 'Restored your Google-linked profile!' : 'Google account linked!';
        if (closeOnboarding) onboardingModal.classList.add('hidden');
      } else {
        statusEl.textContent = 'Google signed in! Enter a username above to finish.';
      }
    } catch (err) {
      statusEl.textContent = err.message || 'Google sign-in failed.';
    }
  }

  btnOnboardGoogle.addEventListener('click', () => handleGoogleAuth(onboardStatus, true));
  btnProfileGoogle.addEventListener('click', () => handleGoogleAuth(profileStatus, false));

  // Friends & Invites Handlers
  let currentInvites = [];

  function renderSocialUI({ friends, requests, invites }) {
    currentInvites = invites || [];
    const reqCount = (requests || []).length;
    friendsBadge.textContent = String(reqCount);
    friendsBadge.classList.toggle('hidden', reqCount === 0);

    // Incoming Friend Requests
    friendRequestsSection.classList.toggle('hidden', reqCount === 0);
    friendRequestsList.innerHTML = '';
    (requests || []).forEach((req) => {
      const row = document.createElement('div');
      row.className = 'friend-row';

      const info = document.createElement('div');
      info.className = 'friend-info';
      const strong = document.createElement('strong');
      strong.textContent = req.fromName || 'Player';
      const idSpan = document.createElement('span');
      idSpan.className = 'id-pill';
      idSpan.textContent = req.fromPlayerId || '';
      info.appendChild(strong);
      info.appendChild(idSpan);

      const actions = document.createElement('div');
      actions.className = 'pwa-banner-actions';
      const acceptBtn = document.createElement('button');
      acceptBtn.className = 'mini-btn go';
      acceptBtn.textContent = 'Accept';
      acceptBtn.addEventListener('click', () => window.onlineManager.acceptFriendRequest(req.fromUid));

      const declineBtn = document.createElement('button');
      declineBtn.className = 'mini-btn';
      declineBtn.textContent = 'Decline';
      declineBtn.addEventListener('click', () => window.onlineManager.declineFriendRequest(req.fromUid));

      actions.appendChild(acceptBtn);
      actions.appendChild(declineBtn);
      row.appendChild(info);
      row.appendChild(actions);
      friendRequestsList.appendChild(row);
    });

    // Friends List
    friendsList.innerHTML = '';
    if (!friends || friends.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-hint';
      empty.textContent = 'No friends yet. Add someone by their Player ID!';
      friendsList.appendChild(empty);
    } else {
      friends.forEach((fr) => {
        const row = document.createElement('div');
        row.className = 'friend-row';

        const info = document.createElement('div');
        info.className = 'friend-info';
        const dot = document.createElement('span');
        dot.className = `status-dot ${fr.online ? 'online' : ''}`;
        const nameEl = document.createElement('strong');
        nameEl.textContent = fr.name;
        const charEl = document.createElement('span');
        charEl.className = 'id-pill';
        charEl.textContent = fr.character === 'girl' ? 'Girl' : 'Boy';
        info.appendChild(dot);
        info.appendChild(nameEl);
        info.appendChild(charEl);

        const actions = document.createElement('div');
        actions.className = 'pwa-banner-actions';

        if (fr.online) {
          const inviteBtn = document.createElement('button');
          inviteBtn.className = 'mini-btn go';
          inviteBtn.textContent = 'Invite';
          inviteBtn.addEventListener('click', async () => {
            friendsStatus.textContent = `Inviting ${fr.name}...`;
            try {
              setMode('online');
              onlineRole = 'host';
              const code = await window.onlineManager.createRoom(
                getPlayerDisplayName(),
                selectedCharacter,
                handleRoomUpdate,
                handleConnectionChange
              );
              await window.onlineManager.inviteFriend(fr.uid, code);
              roomCodeDisplay.textContent = code;
              roomCodeBox.classList.remove('hidden');
              onlineStatus.textContent = `Invited ${fr.name}! Waiting for them to accept...`;
              friendsModal.classList.add('hidden');
            } catch (err) {
              friendsStatus.textContent = err.message || 'Failed to invite friend.';
            }
          });
          actions.appendChild(inviteBtn);
        }

        const removeBtn = document.createElement('button');
        removeBtn.className = 'mini-btn';
        removeBtn.textContent = 'Remove';
        removeBtn.addEventListener('click', () => window.onlineManager.removeFriend(fr.uid));

        actions.appendChild(removeBtn);
        row.appendChild(info);
        row.appendChild(actions);
        friendsList.appendChild(row);
      });
    }

    // Incoming Match Invite Popup
    if (currentInvites.length > 0 && (!activeSceneRef || activeSceneRef.roundOver || !startOverlay.classList.contains('hidden'))) {
      const inv = currentInvites[0];
      inviteMessage.textContent = `${inv.fromName || 'A friend'} invited you to a match!`;
      inviteBanner.classList.remove('hidden');
    } else {
      inviteBanner.classList.add('hidden');
    }
  }

  btnOpenFriends.addEventListener('click', () => {
    friendsStatus.textContent = '';
    friendsModal.classList.remove('hidden');
  });

  btnCloseFriends.addEventListener('click', () => {
    friendsModal.classList.add('hidden');
  });

  async function handleAddFriendSubmit() {
    if (!window.onlineManager) return;
    const raw = (inputFriendId.value || '').trim().toUpperCase();
    if (raw === 'ADMIN-1') {
      friendsStatus.textContent = 'Checking...';
      const isAdmin = await window.onlineManager.checkIsAdmin();
      if (isAdmin) {
        inputFriendId.value = '';
        friendsStatus.textContent = '';
        friendsModal.classList.add('hidden');
        openAdminPanel();
        return;
      }
      friendsStatus.textContent = 'Player ID "ADMIN-1" not found.';
      return;
    }

    friendsStatus.textContent = 'Sending request...';
    try {
      await window.onlineManager.sendFriendRequest(inputFriendId.value);
      inputFriendId.value = '';
      friendsStatus.textContent = 'Friend request sent!';
    } catch (err) {
      friendsStatus.textContent = err.message || 'Failed to send friend request.';
    }
  }

  btnAddFriend.addEventListener('click', handleAddFriendSubmit);
  inputFriendId.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddFriendSubmit();
    }
  });

  // ===== ADMIN PANEL LOGIC =====
  let cachedAdminPlayers = [];
  let pendingConfirmAction = null;

  function openConfirmDialog({ title, message, showInput = false, defaultValue = '', onConfirm }) {
    confirmTitle.textContent = title;
    confirmMessage.textContent = message;
    confirmInputWrap.classList.toggle('hidden', !showInput);
    confirmInput.value = defaultValue;
    pendingConfirmAction = onConfirm;
    confirmModal.classList.remove('hidden');
  }

  btnConfirmNo.addEventListener('click', () => {
    pendingConfirmAction = null;
    confirmModal.classList.add('hidden');
  });

  btnConfirmYes.addEventListener('click', async () => {
    const fn = pendingConfirmAction;
    pendingConfirmAction = null;
    confirmModal.classList.add('hidden');
    if (fn) await fn(confirmInput.value);
  });

  function renderAdminPlayers() {
    const q = (inputAdminSearch.value || '').trim().toLowerCase();
    adminPlayersList.innerHTML = '';
    const filtered = cachedAdminPlayers.filter((p) => {
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) || (p.playerId || '').toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-hint';
      empty.textContent = 'No matching players found.';
      adminPlayersList.appendChild(empty);
      return;
    }

    filtered.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'admin-row';

      const info = document.createElement('div');
      info.className = 'admin-row-info';

      const nameEl = document.createElement('strong');
      nameEl.textContent = p.name || 'Player';
      const idEl = document.createElement('span');
      idEl.className = 'id-pill';
      idEl.textContent = p.playerId || p.uid.slice(0, 6);
      const statsEl = document.createElement('span');
      statsEl.className = 'record-pill';
      statsEl.textContent = `${p.wins || 0}W - ${p.losses || 0}L`;

      info.appendChild(nameEl);
      info.appendChild(idEl);
      info.appendChild(statsEl);

      if (p.banned) {
        const banPill = document.createElement('span');
        banPill.className = 'banned-pill';
        banPill.textContent = 'BANNED';
        info.appendChild(banPill);
      }

      const actions = document.createElement('div');
      actions.className = 'admin-row-actions';

      const renameBtn = document.createElement('button');
      renameBtn.className = 'mini-btn';
      renameBtn.textContent = 'Rename';
      renameBtn.addEventListener('click', () => {
        openConfirmDialog({
          title: 'Rename Player',
          message: `Enter a new username (3-12 characters) for ${p.name || 'Player'}:`,
          showInput: true,
          defaultValue: p.name || '',
          onConfirm: async (newName) => {
            try {
              await window.onlineManager.adminRenamePlayer(p.uid, newName);
              adminStatus.textContent = `Renamed player to "${newName.trim()}".`;
              await refreshAdminData();
            } catch (err) {
              adminStatus.textContent = err.message || 'Rename failed.';
            }
          }
        });
      });

      const resetBtn = document.createElement('button');
      resetBtn.className = 'mini-btn';
      resetBtn.textContent = 'Reset Stats';
      resetBtn.addEventListener('click', () => {
        openConfirmDialog({
          title: 'Reset Stats',
          message: `Reset wins and losses to 0 for ${p.name || 'Player'} (${p.playerId || ''})?`,
          onConfirm: async () => {
            try {
              await window.onlineManager.adminResetStats(p.uid);
              adminStatus.textContent = `Reset stats for ${p.name || 'Player'}.`;
              await refreshAdminData();
            } catch (err) {
              adminStatus.textContent = err.message || 'Reset stats failed.';
            }
          }
        });
      });

      const banBtn = document.createElement('button');
      banBtn.className = `mini-btn ${p.banned ? 'go' : ''}`;
      banBtn.textContent = p.banned ? 'Unban' : 'Ban';
      banBtn.addEventListener('click', () => {
        const nextBan = !p.banned;
        openConfirmDialog({
          title: nextBan ? 'Ban Player' : 'Unban Player',
          message: nextBan
            ? `Ban ${p.name || 'Player'} (${p.playerId || ''}) from creating/joining rooms and sending requests/invites?`
            : `Unban ${p.name || 'Player'} (${p.playerId || ''})?`,
          onConfirm: async () => {
            try {
              await window.onlineManager.adminSetBanned(p.uid, nextBan);
              adminStatus.textContent = `${nextBan ? 'Banned' : 'Unbanned'} ${p.name || 'Player'}.`;
              await refreshAdminData();
            } catch (err) {
              adminStatus.textContent = err.message || 'Ban action failed.';
            }
          }
        });
      });

      const delSoundsBtn = document.createElement('button');
      delSoundsBtn.className = 'mini-btn';
      delSoundsBtn.textContent = 'Delete Sounds';
      delSoundsBtn.addEventListener('click', () => {
        openConfirmDialog({
          title: 'Delete Custom Sounds',
          message: `Permanently delete all custom sounds for ${p.name || 'Player'}?`,
          onConfirm: async () => {
            try {
              await window.onlineManager.adminDeletePlayerSounds(p.uid);
              adminStatus.textContent = `Deleted custom sounds for ${p.name || 'Player'}.`;
            } catch (err) {
              adminStatus.textContent = err.message || 'Failed to delete sounds.';
            }
          }
        });
      });

      actions.appendChild(renameBtn);
      actions.appendChild(resetBtn);
      actions.appendChild(banBtn);
      actions.appendChild(delSoundsBtn);
      row.appendChild(info);
      row.appendChild(actions);
      adminPlayersList.appendChild(row);
    });
  }

  function renderAdminRooms(rooms) {
    adminRoomsList.innerHTML = '';
    if (!rooms || rooms.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-hint';
      empty.textContent = 'No active rooms.';
      adminRoomsList.appendChild(empty);
      return;
    }

    rooms.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'admin-row';

      const info = document.createElement('div');
      info.className = 'admin-row-info';

      const codeEl = document.createElement('strong');
      codeEl.textContent = r.code;
      const playersEl = document.createElement('span');
      playersEl.textContent = `${r.hostName || 'Host'} vs ${r.guestName || 'Waiting'}`;
      const statusEl = document.createElement('span');
      statusEl.className = 'id-pill';
      statusEl.textContent = r.status || 'waiting';

      info.appendChild(codeEl);
      info.appendChild(playersEl);
      info.appendChild(statusEl);

      const closeBtn = document.createElement('button');
      closeBtn.className = 'mini-btn';
      closeBtn.textContent = 'Close Room';
      closeBtn.addEventListener('click', () => {
        openConfirmDialog({
          title: 'Close Room',
          message: `Close active room ${r.code} (${r.hostName || 'Host'} vs ${r.guestName || 'Waiting'})?`,
          onConfirm: async () => {
            try {
              await window.onlineManager.adminCloseRoom(r.code);
              adminStatus.textContent = `Closed room ${r.code}.`;
              await refreshAdminData();
            } catch (err) {
              adminStatus.textContent = err.message || 'Failed to close room.';
            }
          }
        });
      });

      row.appendChild(info);
      row.appendChild(closeBtn);
      adminRoomsList.appendChild(row);
    });
  }

  // ===== ADMIN CHARACTERS TAB =====
  let editingCharId = null;
  let pendingCharPoses = {};

  function resetCharForm() {
    editingCharId = null;
    pendingCharPoses = {};
    charFormTitle.textContent = 'Add New Character';
    inputCharName.value = '';
    inputCharScale.value = '1';
    inputCharFoot.value = '0';
    btnCancelCharEdit.classList.add('hidden');
    renderCharPosePickers();
  }

  function renderCharPosePickers(existingChar = null) {
    charPosePickersEl.innerHTML = '';
    const poses = ['idle', 'punch', 'kick', 'block', 'win'];
    poses.forEach((pose) => {
      const box = document.createElement('div');
      box.className = 'pose-picker';

      const img = document.createElement('img');
      const pending = pendingCharPoses[pose];
      const existing = existingChar && existingChar.poses && existingChar.poses[pose];
      img.src = (pending && pending.dataUrl) || (existing && existing.url) || 'assets/boy_idle.png';
      img.alt = pose;

      const lbl = document.createElement('span');
      lbl.textContent = pose.toUpperCase();

      const fileLabel = document.createElement('label');
      fileLabel.className = 'mini-btn';
      fileLabel.textContent = pending || existing ? 'Replace' : 'Choose';

      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.hidden = true;
      input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file || !window.onlineManager) return;
        adminStatus.textContent = `Processing ${pose} image...`;
        try {
          const processed = await window.onlineManager.processCharacterImage(file);
          pendingCharPoses[pose] = processed;
          img.src = processed.dataUrl;
          fileLabel.textContent = 'Ready';
          adminStatus.textContent = `Processed ${pose} (${Math.round(processed.bytes.length / 1024)} KB WebP).`;
        } catch (err) {
          adminStatus.textContent = err.message || 'Image processing failed.';
        }
      });

      fileLabel.appendChild(input);
      box.appendChild(lbl);
      box.appendChild(img);
      box.appendChild(fileLabel);
      charPosePickersEl.appendChild(box);
    });
  }

  function renderAdminCharacters() {
    if (!window.onlineManager) return;
    adminCharsList.innerHTML = '';
    const chars = Object.values(window.onlineManager.charactersMap || {});
    chars.forEach((ch) => {
      const row = document.createElement('div');
      row.className = 'admin-row';

      const info = document.createElement('div');
      info.className = 'admin-row-info';

      const thumb = document.createElement('img');
      thumb.className = 'char-thumb';
      thumb.src = (ch.poses && ch.poses.idle && ch.poses.idle.url) || 'assets/boy_idle.png';
      thumb.alt = ch.name;

      const nameEl = document.createElement('strong');
      nameEl.textContent = ch.name;

      const badge = document.createElement('span');
      badge.className = `id-pill ${ch.enabled === false ? 'banned-pill' : ''}`;
      badge.textContent = ch.enabled === false ? 'Disabled' : 'Enabled';

      const metaEl = document.createElement('span');
      metaEl.className = 'record-pill';
      metaEl.textContent = `Size ${Number(ch.scale || 1).toFixed(2)}x • Foot ${ch.footOffset || 0}`;

      info.appendChild(thumb);
      info.appendChild(nameEl);
      info.appendChild(badge);
      info.appendChild(metaEl);

      const actions = document.createElement('div');
      actions.className = 'admin-row-actions';

      const editBtn = document.createElement('button');
      editBtn.className = 'mini-btn';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => {
        editingCharId = ch.id;
        pendingCharPoses = {};
        charFormTitle.textContent = `Edit ${ch.name}`;
        inputCharName.value = ch.name;
        inputCharScale.value = String(ch.scale || 1.0);
        inputCharFoot.value = String(ch.footOffset || 0);
        btnCancelCharEdit.classList.remove('hidden');
        renderCharPosePickers(ch);
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.className = `mini-btn ${ch.enabled === false ? 'go' : ''}`;
      toggleBtn.textContent = ch.enabled === false ? 'Enable' : 'Disable';
      toggleBtn.addEventListener('click', async () => {
        try {
          await window.onlineManager.adminSaveCharacter(ch.id, {
            name: ch.name,
            enabled: ch.enabled === false,
            scale: ch.scale || 1.0,
            footOffset: ch.footOffset || 0
          }, {});
          renderAdminCharacters();
          renderCharacterSelectGrid();
          renderLobbyCharButtons();
          adminStatus.textContent = `${ch.enabled === false ? 'Enabled' : 'Disabled'} ${ch.name}.`;
        } catch (err) {
          adminStatus.textContent = err.message || 'Failed to update character.';
        }
      });

      actions.appendChild(editBtn);
      actions.appendChild(toggleBtn);

      if (!ch.builtIn) {
        const delBtn = document.createElement('button');
        delBtn.className = 'mini-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => {
          openConfirmDialog({
            title: 'Delete Character',
            message: `Permanently delete custom character "${ch.name}"?`,
            onConfirm: async () => {
              try {
                await window.onlineManager.adminDeleteCharacter(ch.id);
                renderAdminCharacters();
                renderCharacterSelectGrid();
                renderLobbyCharButtons();
                adminStatus.textContent = `Deleted character "${ch.name}".`;
              } catch (err) {
                adminStatus.textContent = err.message || 'Failed to delete character.';
              }
            }
          });
        });
        actions.appendChild(delBtn);
      }

      row.appendChild(info);
      row.appendChild(actions);
      adminCharsList.appendChild(row);
    });
  }

  btnSaveChar.addEventListener('click', async () => {
    if (!window.onlineManager) return;
    const name = (inputCharName.value || '').trim();
    if (name.length < 2 || name.length > 20) {
      adminStatus.textContent = 'Character name must be 2 to 20 characters.';
      return;
    }

    const isNew = !editingCharId;
    if (isNew) {
      const missing = ['idle', 'punch', 'kick', 'block', 'win'].filter((p) => !pendingCharPoses[p]);
      if (missing.length > 0) {
        adminStatus.textContent = `Please choose all 5 pose images (missing: ${missing.join(', ')}).`;
        return;
      }
    }

    const charId = editingCharId || `${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'char'}_${Date.now().toString(36).slice(-4)}`;
    const existing = window.onlineManager.charactersMap[charId];
    adminStatus.textContent = 'Saving character...';
    try {
      await window.onlineManager.adminSaveCharacter(
        charId,
        {
          name,
          enabled: existing ? existing.enabled !== false : true,
          scale: Number(inputCharScale.value),
          footOffset: Number(inputCharFoot.value)
        },
        pendingCharPoses
      );
      resetCharForm();
      renderAdminCharacters();
      renderCharacterSelectGrid();
      renderLobbyCharButtons();
      adminStatus.textContent = `Saved character "${name}"!`;
    } catch (err) {
      adminStatus.textContent = err.message || 'Failed to save character.';
    }
  });

  btnCancelCharEdit.addEventListener('click', resetCharForm);

  btnAdminDeleteInactive.addEventListener('click', () => {
    openConfirmDialog({
      title: 'Delete Inactive Rooms',
      message: 'Delete all inactive rooms (waiting/ended)? Active playing rooms will NOT be deleted.',
      onConfirm: async () => {
        try {
          const count = await window.onlineManager.adminDeleteInactiveRooms();
          adminStatus.textContent = `Deleted ${count} inactive room(s).`;
          await refreshAdminData();
        } catch (err) {
          adminStatus.textContent = err.message || 'Failed to delete inactive rooms.';
        }
      }
    });
  });

  async function refreshAdminData() {
    if (!window.onlineManager) return;
    adminStatus.textContent = 'Loading...';
    try {
      const [players, rooms] = await Promise.all([
        window.onlineManager.adminListPlayers(),
        window.onlineManager.adminListRooms(),
        window.onlineManager.loadCharacters()
      ]);
      cachedAdminPlayers = players.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      renderAdminPlayers();
      renderAdminCharacters();
      renderAdminRooms(rooms);
      adminStatus.textContent = `Loaded ${players.length} players and ${rooms.length} rooms.`;
    } catch (err) {
      adminStatus.textContent = err.message || 'Failed to load admin data.';
    }
  }

  function openAdminPanel() {
    adminStatus.textContent = '';
    inputAdminSearch.value = '';
    resetCharForm();
    tabAdminPlayers.click();
    adminModal.classList.remove('hidden');
    refreshAdminData();
  }

  btnCloseAdmin.addEventListener('click', () => {
    adminModal.classList.add('hidden');
  });

  function switchAdminTab(tab) {
    tabAdminPlayers.classList.toggle('active', tab === 'players');
    tabAdminChars.classList.toggle('active', tab === 'chars');
    tabAdminRooms.classList.toggle('active', tab === 'rooms');
    panelAdminPlayers.classList.toggle('hidden', tab !== 'players');
    panelAdminChars.classList.toggle('hidden', tab !== 'chars');
    panelAdminRooms.classList.toggle('hidden', tab !== 'rooms');
  }

  tabAdminPlayers.addEventListener('click', () => switchAdminTab('players'));
  tabAdminChars.addEventListener('click', () => switchAdminTab('chars'));
  tabAdminRooms.addEventListener('click', () => switchAdminTab('rooms'));

  btnAdminRefresh.addEventListener('click', refreshAdminData);
  inputAdminSearch.addEventListener('input', renderAdminPlayers);

  btnInviteAccept.addEventListener('click', async () => {
    if (!currentInvites.length || !window.onlineManager) return;
    const inv = currentInvites[0];
    inviteBanner.classList.add('hidden');
    await window.onlineManager.clearMatchInvite(inv.fromUid);
    setMode('online');
    try {
      onlineRole = 'guest';
      const code = await window.onlineManager.joinRoom(
        getPlayerDisplayName(),
        inv.roomCode,
        selectedCharacter,
        handleRoomUpdate,
        handleConnectionChange
      );
      roomCodeDisplay.textContent = code;
      roomCodeBox.classList.remove('hidden');
      onlineStatus.textContent = `Joined ${code}! Pick your fighter and press READY.`;
    } catch (err) {
      onlineRole = null;
      onlineStatus.textContent = err.message || 'Could not join invited room.';
    }
  });

  btnInviteDecline.addEventListener('click', async () => {
    if (!currentInvites.length || !window.onlineManager) return;
    const inv = currentInvites[0];
    inviteBanner.classList.add('hidden');
    await window.onlineManager.clearMatchInvite(inv.fromUid);
  });

  // Boot Profile & Characters on Load
  window.addEventListener('DOMContentLoaded', async () => {
    if (!window.onlineManager) return;
    window.onlineManager.onProfileChange = refreshProfileUI;
    window.onlineManager.onSocialChange = renderSocialUI;
    await window.onlineManager.loadCharacters();
    renderCharacterSelectGrid();
    renderLobbyCharButtons();
    const profile = await window.onlineManager.loadProfile();
    if (!profile) {
      onboardingModal.classList.remove('hidden');
    } else {
      refreshProfileUI(profile);
    }
  });
})();
