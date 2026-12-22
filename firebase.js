import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getDatabase,
  ref,
  set,
  update,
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

function sanitizePlayerName(rawName) {
  const trimmed = (rawName || '').trim();
  if (trimmed.length < 1 || trimmed.length > 12) {
    throw new Error('Please enter a name (1 to 12 characters).');
  }
  return trimmed;
}

class OnlineManager {
  constructor() {
    this.uid = null;
    this.roomCode = null;
    this.role = null; // 'host' | 'guest'
    this.roomRef = null;
    this.unsubRoom = null;
    this.onRoomUpdate = null;
    this.onAuthReady = this._initAuth();
  }

  _initAuth() {
    return new Promise((resolve, reject) => {
      onAuthStateChanged(auth, (user) => {
        if (user) {
          this.uid = user.uid;
          resolve(user.uid);
        }
      });
      signInAnonymously(auth).catch((err) => {
        console.error('Anonymous auth failed:', err);
        reject(err);
      });
    });
  }

  async ensureAuth() {
    if (this.uid) return this.uid;
    return this.onAuthReady;
  }

  async createRoom(rawName, onUpdate) {
    const hostName = sanitizePlayerName(rawName);
    await this.leaveRoom();
    const uid = await this.ensureAuth();
    const code = generateRoomCode();
    const roomRef = ref(db, `rooms/${code}`);

    await set(roomRef, {
      hostUid: uid,
      hostName,
      hostConnected: true,
      hostRematch: false,
      status: 'waiting'
    });

    onDisconnect(ref(db, `rooms/${code}/hostConnected`)).set(false);

    this.roomCode = code;
    this.role = 'host';
    this.roomRef = roomRef;
    this.onRoomUpdate = onUpdate;

    this.unsubRoom = onValue(roomRef, (snap) => {
      const data = snap.val();
      if (this.onRoomUpdate) this.onRoomUpdate(data);
    });

    return code;
  }

  async joinRoom(rawName, rawCode, onUpdate) {
    const guestName = sanitizePlayerName(rawName);
    const code = (rawCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      throw new Error('Enter a valid 6-character room code.');
    }

    await this.leaveRoom();
    const uid = await this.ensureAuth();
    const guestUidRef = ref(db, `rooms/${code}/guestUid`);

    try {
      await set(guestUidRef, uid);
    } catch (err) {
      throw new Error('Room not found, already full, or unavailable.');
    }

    const guestNameRef = ref(db, `rooms/${code}/guestName`);
    const guestConnRef = ref(db, `rooms/${code}/guestConnected`);
    const guestRematchRef = ref(db, `rooms/${code}/guestRematch`);

    await set(guestNameRef, guestName);
    await set(guestConnRef, true);
    await set(guestRematchRef, false);

    onDisconnect(guestUidRef).remove();
    onDisconnect(guestNameRef).remove();
    onDisconnect(guestRematchRef).remove();
    onDisconnect(guestConnRef).set(false);

    const roomRef = ref(db, `rooms/${code}`);
    this.roomCode = code;
    this.role = 'guest';
    this.roomRef = roomRef;
    this.onRoomUpdate = onUpdate;

    this.unsubRoom = onValue(roomRef, (snap) => {
      const data = snap.val();
      if (this.onRoomUpdate) this.onRoomUpdate(data);
    });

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
      // Ignore cleanup errors on disconnect
    }
  }
}

window.onlineManager = new OnlineManager();
