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
  off,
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
    this.roomRef = null;
    this.unsubRoom = null;
    this.unsubConnected = null;
    this.onRoomUpdate = null;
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
    console.log('[Online] Waiting for anonymous sign-in...');
    return this.onAuthReady;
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
      if (snap.val() === true) {
        console.log(`[Online] .info/connected = true (${role} in ${code}), restoring ${field}`);
        // Do NOT delete the room or guest slot on disconnect; only mark presence false
        onDisconnect(connRef).set(false).catch((e) => {
          console.warn('[Online] onDisconnect registration warning:', e);
        });
        set(connRef, true).catch((e) => {
          console.warn('[Online] Presence restore warning:', e);
        });
      } else {
        console.log(`[Online] .info/connected = false (${role} in ${code})`);
      }
    });
  }

  async createRoom(rawName, onUpdate) {
    const hostName = sanitizePlayerName(rawName);
    await this.leaveRoom();
    const uid = await this.ensureAuth();
    const code = normalizeRoomCode(generateRoomCode());
    const roomRef = ref(db, `rooms/${code}`);

    console.log('[Online] Creating room:', code, 'hostName:', hostName, 'uid:', uid);
    await set(roomRef, {
      hostUid: uid,
      hostName,
      hostConnected: true,
      hostRematch: false,
      status: 'waiting'
    });

    this.roomCode = code;
    this.role = 'host';
    this.roomRef = roomRef;
    this.onRoomUpdate = onUpdate;

    this._setupPresence(code, 'host');

    this.unsubRoom = onValue(
      roomRef,
      (snap) => {
        const data = snap.val();
        console.log('[Online] Host room update:', code, data ? data.status : null);
        if (this.onRoomUpdate) this.onRoomUpdate(data);
      },
      (err) => {
        console.error('[Online] Host room listener error:', err);
      }
    );

    return code;
  }

  async joinRoom(rawName, rawCode, onUpdate) {
    const guestName = sanitizePlayerName(rawName);
    const code = normalizeRoomCode(rawCode);
    console.log('[Online] Join step 1: normalized code =', code, 'guestName =', guestName);

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      throw new Error('Enter a valid 6-character room code.');
    }

    await this.leaveRoom();

    console.log('[Online] Join step 2: awaiting anonymous auth...');
    const uid = await this.ensureAuth();
    console.log('[Online] Join step 3: auth uid =', uid);

    const roomRef = ref(db, `rooms/${code}`);
    let roomSnap;
    try {
      console.log('[Online] Join step 4: reading room', code);
      roomSnap = await get(roomRef);
    } catch (err) {
      console.error('[Online] Join step 4 failed (read room):', err);
      throw new Error(formatFirebaseError(err, 'Unable to read room.'));
    }

    if (!roomSnap.exists()) {
      console.warn('[Online] Join step 4: room does not exist:', code);
      throw new Error(`Room "${code}" not found.`);
    }

    const existing = roomSnap.val();
    if (existing.hostUid === uid) {
      throw new Error('You cannot join your own room as a guest.');
    }
    if (existing.guestUid && existing.guestUid !== uid) {
      console.warn('[Online] Join step 4: room is already full:', existing.guestUid);
      throw new Error(`Room "${code}" is already full (max 2 players).`);
    }

    const guestUidRef = ref(db, `rooms/${code}/guestUid`);
    console.log('[Online] Join step 5: running transaction on guestUid...');
    let txResult;
    try {
      txResult = await runTransaction(guestUidRef, (current) => {
        // First local cache value can be null; allow claiming empty slot or re-claiming own slot
        if (current === null || current === uid) {
          return uid;
        }
        return; // Abort transaction if another guest already claimed it
      });
    } catch (err) {
      console.error('[Online] Join step 5 failed (transaction error):', err);
      throw new Error(formatFirebaseError(err, 'Failed to claim guest slot.'));
    }

    console.log('[Online] Join step 5 result: committed =', txResult.committed, 'val =', txResult.snapshot.val());
    if (!txResult.committed || txResult.snapshot.val() !== uid) {
      throw new Error(`Room "${code}" is already full (max 2 players).`);
    }

    console.log('[Online] Join step 6: writing guestName, guestConnected, guestRematch');
    try {
      await set(ref(db, `rooms/${code}/guestName`), guestName);
      await set(ref(db, `rooms/${code}/guestConnected`), true);
      await set(ref(db, `rooms/${code}/guestRematch`), false);
    } catch (err) {
      console.error('[Online] Join step 6 failed:', err);
      throw new Error(formatFirebaseError(err, 'Failed to save player name.'));
    }

    this.roomCode = code;
    this.role = 'guest';
    this.roomRef = roomRef;
    this.onRoomUpdate = onUpdate;

    this._setupPresence(code, 'guest');

    console.log('[Online] Join step 7: attaching onValue listener on room', code);
    this.unsubRoom = onValue(
      roomRef,
      (snap) => {
        const data = snap.val();
        console.log('[Online] Guest room update:', code, data ? data.status : null);
        if (this.onRoomUpdate) this.onRoomUpdate(data);
      },
      (err) => {
        console.error('[Online] Guest room listener error:', err);
      }
    );

    return code;
  }

  async setRoomStatus(status) {
    if (!this.roomCode || this.role !== 'host') return;
    await set(ref(db, `rooms/${this.roomCode}/status`), status);
  }

  async setRematchAccepted(accepted) {
    if (!this.roomCode || !this.role) return;
    const field = this.role === 'host' ? 'hostRematch' : 'guestRematch';
    await set(ref(db, `rooms/${this.roomCode}/${field}`), Boolean(accepted));
  }

  async resetRematchFlags() {
    if (!this.roomCode || this.role !== 'host') return;
    await update(ref(db, `rooms/${this.roomCode}`), {
      hostRematch: false,
      guestRematch: false
    });
  }

  pushState(stateObj) {
    if (!this.roomCode || this.role !== 'host') return;
    set(ref(db, `rooms/${this.roomCode}/state`), stateObj).catch(() => {});
  }

  pushGuestInput(inputObj) {
    if (!this.roomCode || this.role !== 'guest') return;
    set(ref(db, `rooms/${this.roomCode}/guestInput`), inputObj).catch(() => {});
  }

  async leaveRoom() {
    if (this.unsubConnected) {
      this.unsubConnected();
      this.unsubConnected = null;
    }
    if (this.unsubRoom) {
      this.unsubRoom();
      this.unsubRoom = null;
    }
    if (this.roomRef) {
      off(this.roomRef);
    }

    const code = this.roomCode;
    const role = this.role;
    this.roomCode = null;
    this.role = null;
    this.roomRef = null;
    this.onRoomUpdate = null;

    if (!code) return;

    console.log('[Online] Leaving room:', code, 'role:', role);
    try {
      if (role === 'host') {
        await remove(ref(db, `rooms/${code}`));
      } else if (role === 'guest') {
        await update(ref(db, `rooms/${code}`), {
          guestUid: null,
          guestName: null,
          guestConnected: null,
          guestRematch: null,
          guestInput: null
        });
      }
    } catch (e) {
      console.warn('[Online] Cleanup warning on leaveRoom:', e);
    }
  }
}

window.onlineManager = new OnlineManager();
