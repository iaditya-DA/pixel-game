import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  runTransaction,
  onValue,
  onDisconnect,
  remove
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js';

const firebaseConfig = {
  apiKey: "AIzaSyCuvFwPU_uHtD_L92_lIWLJmbpiLcPtHoA",
  authDomain: "pixel-game-ebfa0.firebaseapp.com",
  databaseURL: "https://pixel-game-ebfa0-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "pixel-game-ebfa0",
  storageBucket: "pixel-game-ebfa0.firebasestorage.app",
  messagingSenderId: "17710572882",
  appId: "1:17710572882:web:f380c7bb77ca1cdb47068b"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function normalizeRoomCode(rawCode) {
  return (rawCode || '').trim().toUpperCase();
}

function sanitizePlayerName(rawName) {
  const trimmed = (rawName || '').trim();
  if (trimmed.length < 1 || trimmed.length > 12) {
    throw new Error('Please enter a name (1 to 12 characters).');
  }
  return trimmed;
}

function formatFirebaseError(err, fallback) {
  if (!err) return fallback;
  if (err.code && err.message) return `${err.code}: ${err.message}`;
  return err.message || fallback;
}

class OnlineManager {
  constructor() {
    this.uid = null;
    this.roomCode = null;
    this.role = null; // 'host' | 'guest'
    this.matchId = 1;
    this.isConnected = true;
    this.pingMs = null;

    this.roomListeners = new Set();
    this.matchListeners = new Set();
    this.unsubConnected = null;
    this.pingTimer = null;

    this.writeTimestamps = [];
    this.onMetaUpdate = null;
    this.onConnectionChange = null;
    this.metaCache = {};

    this.onAuthReady = this._initAuth();
  }

  _initAuth() {
    return new Promise((resolve, reject) => {
      onAuthStateChanged(auth, (user) => {
        if (user) {
          this.uid = user.uid;
          console.log('[Online] Anonymous auth ready, uid:', user.uid);
          resolve(user.uid);
        }
      });
      signInAnonymously(auth).catch((err) => {
        console.error('[Online] Anonymous auth failed:', err);
        reject(err);
      });
    });
  }

  async ensureAuth() {
    if (this.uid) return this.uid;
    return this.onAuthReady;
  }

  getListenerCount() {
    return this.roomListeners.size + this.matchListeners.size + (this.unsubConnected ? 1 : 0);
  }

  getWriteRatePerSec() {
    const now = performance.now();
    this.writeTimestamps = this.writeTimestamps.filter((t) => now - t < 1000);
    return this.writeTimestamps.length;
  }

  _recordWrite() {
    const now = performance.now();
    this.writeTimestamps.push(now);
    if (this.writeTimestamps.length > 60) {
      this.writeTimestamps = this.writeTimestamps.filter((t) => now - t < 1000);
    }
  }

  detachMatchListeners() {
    for (const unsub of this.matchListeners) {
      try { unsub(); } catch (e) {}
    }
    this.matchListeners.clear();
  }

  detachAllListeners() {
    this.detachMatchListeners();
    for (const unsub of this.roomListeners) {
      try { unsub(); } catch (e) {}
    }
    this.roomListeners.clear();
    if (this.unsubConnected) {
      try { this.unsubConnected(); } catch (e) {}
      this.unsubConnected = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  _setupPresence(code, role) {
    if (this.unsubConnected) {
      this.unsubConnected();
      this.unsubConnected = null;
    }
    const connectedRef = ref(db, '.info/connected');
    const field = role === 'host' ? 'hostConnected' : 'guestConnected';
    const connRef = ref(db, `rooms/${code}/${field}`);

    this.unsubConnected = onValue(connectedRef, (snap) => {
      const connected = snap.val() === true;
      this.isConnected = connected;
      if (connected) {
        onDisconnect(connRef).set(false).catch(() => {});
        set(connRef, true).catch(() => {});
      }
      if (this.onConnectionChange) this.onConnectionChange(connected);
    });

    if (this.pingTimer) clearInterval(this.pingTimer);
    const measurePing = async () => {
      if (!this.roomCode || !this.isConnected) return;
      const t0 = performance.now();
      try {
        await get(ref(db, `rooms/${this.roomCode}/matchId`));
        this.pingMs = Math.round(performance.now() - t0);
      } catch (e) {
        // Ignore transient ping error
      }
    };
    measurePing();
    this.pingTimer = setInterval(measurePing, 3000);
  }

  _attachRoomChildListeners(code) {
    // Listen ONLY to small metadata child paths, never the whole room
    const fields = ['status', 'hostName', 'guestName', 'guestUid', 'hostConnected', 'guestConnected', 'matchId', 'rematchReady'];
    for (const field of fields) {
      const unsub = onValue(
        ref(db, `rooms/${code}/${field}`),
        (snap) => {
          this.metaCache[field] = snap.val();
          if (field === 'matchId' && typeof this.metaCache.matchId === 'number') {
            this.matchId = this.metaCache.matchId;
          }
          if (this.onMetaUpdate) this.onMetaUpdate({ ...this.metaCache });
        },
        (err) => {
          console.error(`[Online] Listener error on ${field}:`, err);
        }
      );
      this.roomListeners.add(unsub);
    }
  }

  // Match-scoped child listener: Host listens ONLY to guestInput; Guest listens ONLY to state
  attachMatchListener(onData) {
    this.detachMatchListeners();
    if (!this.roomCode || !this.role) return;

    const childPath = this.role === 'host' ? 'guestInput' : 'state';
    const unsub = onValue(
      ref(db, `rooms/${this.roomCode}/${childPath}`),
      (snap) => {
        const val = snap.val();
        if (val && onData) onData(val);
      },
      (err) => {
        console.error(`[Online] Match listener error on ${childPath}:`, err);
      }
    );
    this.matchListeners.add(unsub);
    console.log(`[Online] Attached ${childPath} listener. Active listeners: ${this.getListenerCount()}`);
  }

  async createRoom(rawName, onMetaUpdate, onConnectionChange) {
    const hostName = sanitizePlayerName(rawName);
    await this.leaveRoom();
    const uid = await this.ensureAuth();
    const code = normalizeRoomCode(generateRoomCode());

    console.log('[Online] Creating room:', code, 'hostName:', hostName, 'uid:', uid);
    this.matchId = 1;
    this.metaCache = {
      hostUid: uid,
      hostName,
      hostConnected: true,
      matchId: 1,
      rematchReady: { host: false, guest: false },
      status: 'waiting'
    };

    await set(ref(db, `rooms/${code}`), this.metaCache);

    this.roomCode = code;
    this.role = 'host';
    this.onMetaUpdate = onMetaUpdate;
    this.onConnectionChange = onConnectionChange;

    this._setupPresence(code, 'host');
    this._attachRoomChildListeners(code);

    return code;
  }

  async joinRoom(rawName, rawCode, onMetaUpdate, onConnectionChange) {
    const guestName = sanitizePlayerName(rawName);
    const code = normalizeRoomCode(rawCode);
    console.log('[Online] Join step 1: normalized code =', code, 'guestName =', guestName);

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      throw new Error('Enter a valid 6-character room code.');
    }

    await this.leaveRoom();
    const uid = await this.ensureAuth();

    const roomRef = ref(db, `rooms/${code}`);
    let roomSnap;
    try {
      roomSnap = await get(roomRef);
    } catch (err) {
      throw new Error(formatFirebaseError(err, 'Unable to read room.'));
    }

    if (!roomSnap.exists()) {
      throw new Error(`Room "${code}" not found.`);
    }

    const existing = roomSnap.val();
    if (existing.hostUid === uid) {
      throw new Error('You cannot join your own room as a guest.');
    }
    if (existing.guestUid && existing.guestUid !== uid) {
      throw new Error(`Room "${code}" is already full (max 2 players).`);
    }

    const guestUidRef = ref(db, `rooms/${code}/guestUid`);
    let txResult;
    try {
      txResult = await runTransaction(guestUidRef, (current) => {
        if (current === null || current === uid) return uid;
        return;
      });
    } catch (err) {
      throw new Error(formatFirebaseError(err, 'Failed to claim guest slot.'));
    }

    if (!txResult.committed || txResult.snapshot.val() !== uid) {
      throw new Error(`Room "${code}" is already full (max 2 players).`);
    }

    await set(ref(db, `rooms/${code}/guestName`), guestName);
    await set(ref(db, `rooms/${code}/guestConnected`), true);
    await set(ref(db, `rooms/${code}/rematchReady/guest`), false);

    this.roomCode = code;
    this.role = 'guest';
    this.matchId = existing.matchId || 1;
    this.metaCache = {
      status: existing.status,
      hostName: existing.hostName,
      guestName,
      guestUid: uid,
      hostConnected: existing.hostConnected,
      guestConnected: true,
      matchId: this.matchId,
      rematchReady: existing.rematchReady || { host: false, guest: false }
    };
    this.onMetaUpdate = onMetaUpdate;
    this.onConnectionChange = onConnectionChange;

    this._setupPresence(code, 'guest');
    this._attachRoomChildListeners(code);

    return code;
  }

  async setRoomStatus(status) {
    if (!this.roomCode || this.role !== 'host') return;
    await set(ref(db, `rooms/${this.roomCode}/status`), status);
  }

  async setRematchReady(ready) {
    if (!this.roomCode || !this.role) return;
    await set(ref(db, `rooms/${this.roomCode}/rematchReady/${this.role}`), Boolean(ready));
  }

  // Host atomically resets match state, inputs, rematch flags, and increments matchId
  async atomicRematchReset(nextMatchId, initialState) {
    if (!this.roomCode || this.role !== 'host') return;
    this.matchId = nextMatchId;
    this._recordWrite();
    try {
      await update(ref(db, `rooms/${this.roomCode}`), {
        matchId: nextMatchId,
        state: initialState,
        guestInput: null,
        'rematchReady/host': null,
        'rematchReady/guest': null
      });
    } catch (err) {
      console.error('[Online] atomicRematchReset failed:', err);
      throw err;
    }
  }

  pushState(stateObj) {
    if (!this.roomCode || this.role !== 'host') return;
    this._recordWrite();
    set(ref(db, `rooms/${this.roomCode}/state`), stateObj).catch(() => {});
  }

  pushGuestInput(inputObj) {
    if (!this.roomCode || this.role !== 'guest') return;
    this._recordWrite();
    set(ref(db, `rooms/${this.roomCode}/guestInput`), inputObj).catch(() => {});
  }

  async leaveRoom() {
    this.detachAllListeners();

    const code = this.roomCode;
    const role = this.role;
    this.roomCode = null;
    this.role = null;
    this.matchId = 1;
    this.pingMs = null;
    this.metaCache = {};
    this.onMetaUpdate = null;
    this.onConnectionChange = null;

    if (!code) return;

    try {
      if (role === 'host') {
        await remove(ref(db, `rooms/${code}`));
      } else if (role === 'guest') {
        await update(ref(db, `rooms/${code}`), {
          guestUid: null,
          guestName: null,
          guestConnected: null,
          'rematchReady/guest': null,
          guestInput: null
        });
      }
    } catch (e) {
      // Ignore cleanup errors
    }
  }
}

window.onlineManager = new OnlineManager();
