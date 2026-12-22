import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  GoogleAuthProvider,
  linkWithPopup,
  signInWithCredential
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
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

import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  Bytes,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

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
const firestore = getFirestore(app);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(len) {
  let code = '';
  for (let i = 0; i < len; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function normalizeRoomCode(rawCode) {
  return (rawCode || '').trim().toUpperCase();
}

function normalizePlayerId(rawId) {
  return (rawId || '').trim().toUpperCase();
}

function sanitizeUsername(rawName) {
  const trimmed = (rawName || '').trim();
  if (trimmed.length < 3 || trimmed.length > 12) {
    throw new Error('Username must be 3 to 12 characters.');
  }
  return trimmed;
}

function sanitizeCharId(raw) {
  const id = (raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return /^[a-z0-9_-]{1,24}$/.test(id) ? id : 'boy';
}

const DEFAULT_CHARACTERS = {
  boy: {
    id: 'boy',
    name: 'Boy (Blue Gloves)',
    enabled: true,
    scale: 1.0,
    footOffset: 0,
    builtIn: true,
    poses: {
      idle:  { url: 'assets/boy_idle.png',  width: 1097, height: 1434, maxY: 1419 },
      punch: { url: 'assets/boy_punch.png', width: 1097, height: 1434, maxY: 1399 },
      kick:  { url: 'assets/boy_kick.png',  width: 1097, height: 1434, maxY: 1412 },
      block: { url: 'assets/boy_block.png', width: 1097, height: 1434, maxY: 1413 },
      win:   { url: 'assets/boy_win.png',   width: 1097, height: 1434, maxY: 1415 }
    }
  },
  girl: {
    id: 'girl',
    name: 'Girl (Red Gloves)',
    enabled: true,
    scale: 1.0,
    footOffset: 0,
    builtIn: true,
    poses: {
      idle:  { url: 'assets/girl_idle.png',  width: 1024, height: 1536, maxY: 1531 },
      punch: { url: 'assets/girl_punch.png', width: 1024, height: 1536, maxY: 1482 },
      kick:  { url: 'assets/girl_kick.png',  width: 1024, height: 1536, maxY: 1491 },
      block: null,
      win:   { url: 'assets/girl_win.png',   width: 1024, height: 1536, maxY: 1517 }
    }
  }
};

function formatFirebaseError(err, fallback) {
  if (!err) return fallback;
  if (err.code && err.message) return `${err.code}: ${err.message}`;
  return err.message || fallback;
}

class OnlineManager {
  constructor() {
    this.uid = null;
    this.isGoogleLinked = false;
    this.profile = null;
    this.roomCode = null;
    this.role = null; // 'host' | 'guest'
    this.matchId = 1;
    this.isConnected = true;
    this.pingMs = null;

    this.roomListeners = new Set();
    this.matchListeners = new Set();
    this.socialListeners = new Set();
    this.friendProfileUnsubs = new Map();

    this.unsubConnected = null;
    this.unsubUserPresence = null;
    this.pingTimer = null;

    this.writeTimestamps = [];
    this.onMetaUpdate = null;
    this.onConnectionChange = null;
    this.onProfileChange = null;
    this.onSocialChange = null;

    this.metaCache = {};
    this.charactersMap = JSON.parse(JSON.stringify(DEFAULT_CHARACTERS));
    this.friendsMap = {}; // uid -> { uid, name, playerId, character, online }
    this.friendRequests = {}; // fromUid -> req
    this.matchInvites = {}; // fromUid -> invite

    this.onAuthReady = this._initAuth();
  }

  _initAuth() {
    return new Promise((resolve, reject) => {
      onAuthStateChanged(auth, (user) => {
        if (user) {
          this.uid = user.uid;
          this.isGoogleLinked = Boolean(
            user.providerData && user.providerData.some((p) => p.providerId === 'google.com')
          );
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

  // ===== PROFILE & GOOGLE ACCOUNT =====

  async loadProfile() {
    const uid = await this.ensureAuth();
    try {
      const snap = await get(ref(db, `users/${uid}`));
      if (snap.exists()) {
        this.profile = snap.val();
        this._startUserPresenceAndSocial(uid);
        if (this.onProfileChange) this.onProfileChange(this.profile);
        return this.profile;
      }
      return null;
    } catch (err) {
      console.warn('[Profile] Failed to load profile:', err);
      return null;
    }
  }

  async createProfile(rawName, selectedChar = 'boy') {
    const name = sanitizeUsername(rawName);
    const uid = await this.ensureAuth();
    const character = sanitizeCharId(selectedChar);

    // Reserve a unique BX-XXXXX Player ID with a transaction
    let playerId = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = `BX-${generateCode(5)}`;
      const idRef = ref(db, `playerIds/${candidate}`);
      const tx = await runTransaction(idRef, (current) => {
        if (current === null || current === uid) return uid;
        return;
      });
      if (tx.committed && tx.snapshot.val() === uid) {
        playerId = candidate;
        break;
      }
    }

    if (!playerId) {
      throw new Error('Could not reserve a unique Player ID. Please try again.');
    }

    const profileData = {
      name,
      playerId,
      character,
      wins: 0,
      losses: 0,
      online: true
    };

    await set(ref(db, `users/${uid}`), profileData);
    this.profile = profileData;
    this._startUserPresenceAndSocial(uid);
    if (this.onProfileChange) this.onProfileChange(this.profile);
    return profileData;
  }

  async renameProfile(rawName) {
    const name = sanitizeUsername(rawName);
    const uid = await this.ensureAuth();
    await set(ref(db, `users/${uid}/name`), name);
    if (this.profile) this.profile.name = name;
    if (this.onProfileChange) this.onProfileChange(this.profile);
    return name;
  }

  async saveSelectedCharacter(char) {
    const valid = sanitizeCharId(char);
    if (this.profile) {
      this.profile.character = valid;
      if (this.onProfileChange) this.onProfileChange(this.profile);
    }
    if (this.uid && this.profile) {
      try {
        await set(ref(db, `users/${this.uid}/character`), valid);
      } catch (e) {
        // Ignore transient write error
      }
    }
  }

  async recordMatchResult(won) {
    if (!this.uid || !this.profile) return;
    const field = won ? 'wins' : 'losses';
    try {
      const tx = await runTransaction(ref(db, `users/${this.uid}/${field}`), (cur) => (cur || 0) + 1);
      if (tx.committed && this.profile) {
        this.profile[field] = tx.snapshot.val();
        if (this.onProfileChange) this.onProfileChange(this.profile);
      }
    } catch (e) {
      // Ignore stats error
    }
  }

  async signInWithGoogle() {
    await this.ensureAuth();
    const provider = new GoogleAuthProvider();
    try {
      const res = await linkWithPopup(auth.currentUser, provider);
      this.uid = res.user.uid;
      this.isGoogleLinked = true;
      if (this.onProfileChange) this.onProfileChange(this.profile);
      return { linked: true, restored: false, profile: this.profile };
    } catch (err) {
      if (err.code === 'auth/credential-already-in-use') {
        const cred = GoogleAuthProvider.credentialFromError(err);
        if (!cred) throw new Error('Unable to sign in with that Google account.');
        this._stopUserPresenceAndSocial();
        const userCred = await signInWithCredential(auth, cred);
        this.uid = userCred.user.uid;
        this.isGoogleLinked = true;
        const restoredProfile = await this.loadProfile();
        return { linked: true, restored: Boolean(restoredProfile), profile: restoredProfile };
      }
      throw new Error(formatFirebaseError(err, 'Google sign-in failed.'));
    }
  }

  // ===== USER PRESENCE & SOCIAL LISTENERS =====

  _stopUserPresenceAndSocial() {
    if (this.unsubUserPresence) {
      try { this.unsubUserPresence(); } catch (e) {}
      this.unsubUserPresence = null;
    }
    for (const unsub of this.socialListeners) {
      try { unsub(); } catch (e) {}
    }
    this.socialListeners.clear();
    for (const unsub of this.friendProfileUnsubs.values()) {
      try { unsub(); } catch (e) {}
    }
    this.friendProfileUnsubs.clear();
    this.friendsMap = {};
    this.friendRequests = {};
    this.matchInvites = {};
  }

  _emitSocialChange() {
    if (this.onSocialChange) {
      this.onSocialChange({
        friends: Object.values(this.friendsMap),
        requests: Object.values(this.friendRequests),
        invites: Object.values(this.matchInvites)
      });
    }
  }

  _startUserPresenceAndSocial(uid) {
    this._stopUserPresenceAndSocial();

    // Presence on users/{uid}/online
    const onlineRef = ref(db, `users/${uid}/online`);
    this.unsubUserPresence = onValue(ref(db, '.info/connected'), (snap) => {
      if (snap.val() === true) {
        onDisconnect(onlineRef).set(false).catch(() => {});
        set(onlineRef, true).catch(() => {});
      }
    });

    // Listen to incoming friend requests
    this.socialListeners.add(
      onValue(ref(db, `friendRequests/${uid}`), (snap) => {
        this.friendRequests = snap.val() || {};
        this._emitSocialChange();
      })
    );

    // Listen to incoming match invites
    this.socialListeners.add(
      onValue(ref(db, `matchInvites/${uid}`), (snap) => {
        this.matchInvites = snap.val() || {};
        this._emitSocialChange();
      })
    );

    // Listen to friendships list and attach per-friend profile listeners
    this.socialListeners.add(
      onValue(ref(db, `friendships/${uid}`), (snap) => {
        const val = snap.val() || {};
        const friendUids = Object.keys(val).filter((k) => val[k]);

        // Unsubscribe removed friends
        for (const [fUid, unsub] of this.friendProfileUnsubs.entries()) {
          if (!friendUids.includes(fUid)) {
            unsub();
            this.friendProfileUnsubs.delete(fUid);
            delete this.friendsMap[fUid];
          }
        }

        // Subscribe to new friends
        for (const fUid of friendUids) {
          if (!this.friendProfileUnsubs.has(fUid)) {
            const unsub = onValue(ref(db, `users/${fUid}`), (uSnap) => {
              const u = uSnap.val();
              if (u) {
                this.friendsMap[fUid] = {
                  uid: fUid,
                  name: u.name || 'Player',
                  playerId: u.playerId || '',
                  character: u.character || 'boy',
                  online: Boolean(u.online)
                };
              }
              this._emitSocialChange();
            });
            this.friendProfileUnsubs.set(fUid, unsub);
          }
        }

        this._emitSocialChange();
      })
    );
  }

  async sendFriendRequest(rawPlayerId) {
    const uid = await this.ensureAuth();
    if (!this.profile) throw new Error('Create your profile first.');
    if (this.profile.banned) throw new Error('Your account is banned from online features.');
    const targetId = normalizePlayerId(rawPlayerId);
    if (!/^BX-[A-Z0-9]{5}$/.test(targetId)) {
      throw new Error('Enter a valid Player ID (e.g. BX-7K2P9).');
    }
    if (targetId === this.profile.playerId) {
      throw new Error('You cannot add yourself.');
    }

    const idSnap = await get(ref(db, `playerIds/${targetId}`));
    if (!idSnap.exists()) {
      throw new Error(`Player ID "${targetId}" not found.`);
    }
    const targetUid = idSnap.val();
    if (targetUid === uid) {
      throw new Error('You cannot add yourself.');
    }
    if (this.friendsMap[targetUid]) {
      throw new Error('Already in your friends list.');
    }

    await set(ref(db, `friendRequests/${targetUid}/${uid}`), {
      fromUid: uid,
      fromName: this.profile.name,
      fromPlayerId: this.profile.playerId,
      createdAt: Date.now()
    });
  }

  async acceptFriendRequest(fromUid) {
    const uid = await this.ensureAuth();
    await update(ref(db), {
      [`friendships/${uid}/${fromUid}`]: true,
      [`friendships/${fromUid}/${uid}`]: true,
      [`friendRequests/${uid}/${fromUid}`]: null
    });
  }

  async declineFriendRequest(fromUid) {
    const uid = await this.ensureAuth();
    await remove(ref(db, `friendRequests/${uid}/${fromUid}`));
  }

  async removeFriend(friendUid) {
    const uid = await this.ensureAuth();
    await update(ref(db), {
      [`friendships/${uid}/${friendUid}`]: null,
      [`friendships/${friendUid}/${uid}`]: null
    });
  }

  async inviteFriend(friendUid, roomCode) {
    const uid = await this.ensureAuth();
    if (!this.profile) throw new Error('Profile required.');
    if (this.profile.banned) throw new Error('Your account is banned from online features.');
    await set(ref(db, `matchInvites/${friendUid}/${uid}`), {
      fromUid: uid,
      fromName: this.profile.name,
      roomCode,
      createdAt: Date.now()
    });
  }

  async clearMatchInvite(fromUid) {
    const uid = await this.ensureAuth();
    await remove(ref(db, `matchInvites/${uid}/${fromUid}`));
  }

  // ===== FIRESTORE CUSTOM SOUNDS =====

  async saveCustomSound(slot, wavBytes) {
    const uid = await this.ensureAuth();
    if (!['punch', 'kick', 'hit', 'win'].includes(slot)) {
      throw new Error('Invalid sound slot.');
    }
    if (!wavBytes || wavBytes.length > 153600) {
      throw new Error('Sound must be 150 KB or smaller.');
    }
    await setDoc(doc(firestore, 'users', uid, 'sounds', slot), {
      uid,
      audio: Bytes.fromUint8Array(wavBytes),
      updatedAt: serverTimestamp()
    });
  }

  async deleteCustomSound(slot) {
    const uid = await this.ensureAuth();
    await deleteDoc(doc(firestore, 'users', uid, 'sounds', slot));
  }

  async preloadOpponentSounds(opponentUid) {
    if (!opponentUid || !window.soundManager) return;
    window.soundManager.clearOpponentSounds();
    const slots = ['punch', 'kick', 'hit', 'win'];

    const downloadAll = Promise.all(
      slots.map(async (slot) => {
        try {
          const snap = await getDoc(doc(firestore, 'users', opponentUid, 'sounds', slot));
          if (snap.exists()) {
            const data = snap.data();
            if (data && data.audio && typeof data.audio.toUint8Array === 'function') {
              await window.soundManager.setOpponentSoundBytes(slot, data.audio.toUint8Array());
            }
          }
        } catch (e) {
          // Missing or failed sound falls back to default
        }
      })
    );

    // Never block the match for more than 5 seconds
    await Promise.race([
      downloadAll,
      new Promise((resolve) => setTimeout(resolve, 5000))
    ]);
  }

  getOpponentUid() {
    if (!this.metaCache) return null;
    if (this.role === 'host') return this.metaCache.guestUid || null;
    if (this.role === 'guest') return this.metaCache.hostUid || null;
    return null;
  }

  // ===== ADMIN PANEL METHODS =====

  async checkIsAdmin() {
    const uid = await this.ensureAuth();
    try {
      const snap = await get(ref(db, `admins/${uid}`));
      return snap.exists() && snap.val() === true;
    } catch (err) {
      console.error(`[Admin] Failed to read admins/${uid}:`, err);
      return false;
    }
  }

  async adminListPlayers() {
    const snap = await get(ref(db, 'users'));
    if (!snap.exists()) return [];
    const val = snap.val();
    return Object.keys(val).map((uid) => ({ uid, ...val[uid] }));
  }

  async adminRenamePlayer(targetUid, rawName) {
    const name = sanitizeUsername(rawName);
    await set(ref(db, `users/${targetUid}/name`), name);
    return name;
  }

  async adminResetStats(targetUid) {
    await update(ref(db, `users/${targetUid}`), { wins: 0, losses: 0 });
  }

  async adminSetBanned(targetUid, banned) {
    await set(ref(db, `users/${targetUid}/banned`), Boolean(banned));
  }

  async adminDeletePlayerSounds(targetUid) {
    const slots = ['punch', 'kick', 'hit', 'win'];
    await Promise.all(
      slots.map((slot) => deleteDoc(doc(firestore, 'users', targetUid, 'sounds', slot)))
    );
  }

  async adminListRooms() {
    const snap = await get(ref(db, 'rooms'));
    if (!snap.exists()) return [];
    const val = snap.val();
    return Object.keys(val).map((code) => ({ code, ...val[code] }));
  }

  async adminCloseRoom(roomCode) {
    await remove(ref(db, `rooms/${roomCode}`));
  }

  async adminDeleteInactiveRooms() {
    const rooms = await this.adminListRooms();
    const inactive = rooms.filter((r) => r.status !== 'playing');
    await Promise.all(inactive.map((r) => remove(ref(db, `rooms/${r.code}`))));
    return inactive.length;
  }

  // ===== CHARACTERS (FIRESTORE) =====

  _uint8ToWebpDataUrl(bytes) {
    let binary = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return `data:image/webp;base64,${btoa(binary)}`;
  }

  async processCharacterImage(file) {
    if (!file) throw new Error('No file selected.');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Invalid image file.'));
        i.src = url;
      });

      const targetH = 512;
      const aspect = img.width / img.height;
      const targetW = Math.max(64, Math.round(targetH * aspect));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const imgData = ctx.getImageData(0, 0, targetW, targetH).data;
      let hasTransparent = false;
      let maxY = 0;
      for (let y = 0; y < targetH; y++) {
        for (let x = 0; x < targetW; x++) {
          const a = imgData[(y * targetW + x) * 4 + 3];
          if (a < 250) hasTransparent = true;
          if (a > 10 && y > maxY) maxY = y;
        }
      }

      if (!hasTransparent) {
        throw new Error('Image must have a transparent background.');
      }

      let blob = null;
      for (const q of [0.88, 0.76, 0.64, 0.50]) {
        blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', q));
        if (blob && blob.size <= 204800) break;
      }

      if (!blob || blob.size > 204800) {
        throw new Error('Image exceeds 200 KB even after WebP compression.');
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      return {
        bytes,
        dataUrl: this._uint8ToWebpDataUrl(bytes),
        width: targetW,
        height: targetH,
        maxY: maxY || targetH - 1
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  _loadImageElement(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async ensureCharactersReady(charIds = []) {
    await this.ensureAuth();
    const needed = [...new Set(charIds.filter(Boolean))];
    const missing = needed.some((id) => {
      const c = this.charactersMap[id];
      return !c || !c.poses || !c.poses.idle;
    });
    if (missing) {
      await Promise.race([
        this.loadCharacters(),
        new Promise((r) => setTimeout(r, 5000))
      ]);
    }
    // Pre-decode Image elements for all needed characters so Phaser can add them synchronously
    await Promise.all(
      needed.map(async (id) => {
        const ch = this.charactersMap[id];
        if (!ch || !ch.poses) return;
        await Promise.all(
          ['idle', 'punch', 'kick', 'block', 'win'].map(async (pose) => {
            const p = ch.poses[pose];
            if (p && p.url && !p.imgEl) {
              p.imgEl = await this._loadImageElement(p.url);
            }
          })
        );
      })
    );
  }

  async loadCharacters() {
    await this.ensureAuth();
    const map = JSON.parse(JSON.stringify(DEFAULT_CHARACTERS));
    try {
      const snap = await getDocs(collection(firestore, 'characters'));
      const docs = [];
      snap.forEach((d) => docs.push({ id: d.id, ...d.data() }));

      await Promise.all(
        docs.map(async (c) => {
          const id = sanitizeCharId(c.id);
          const base = map[id] || {
            id,
            name: c.name || id,
            enabled: true,
            scale: 1.0,
            footOffset: 0,
            builtIn: false,
            poses: {}
          };
          base.name = c.name || base.name;
          base.enabled = c.enabled !== false;
          base.scale = typeof c.scale === 'number' ? c.scale : 1.0;
          base.footOffset = typeof c.footOffset === 'number' ? c.footOffset : 0;
          base.builtIn = id === 'boy' || id === 'girl';

          const poseSnap = await getDocs(collection(firestore, 'characters', id, 'poses'));
          poseSnap.forEach((pDoc) => {
            const p = pDoc.data();
            if (p && p.image && typeof p.image.toUint8Array === 'function') {
              const bytes = p.image.toUint8Array();
              base.poses[pDoc.id] = {
                url: this._uint8ToWebpDataUrl(bytes),
                width: p.width || 400,
                height: p.height || 512,
                maxY: p.maxY || 500
              };
            }
          });
          map[id] = base;
        })
      );
    } catch (err) {
      console.warn('[Characters] Failed to load custom characters, using defaults:', err);
    }
    this.charactersMap = map;
    return Object.values(this.charactersMap);
  }

  getEnabledCharacters() {
    return Object.values(this.charactersMap).filter((c) => c.enabled !== false);
  }

  getCharacter(id) {
    return this.charactersMap[id] || this.charactersMap.boy || DEFAULT_CHARACTERS.boy;
  }

  async adminSaveCharacter(id, meta, poseMap = {}) {
    const cleanId = sanitizeCharId(id);
    const name = (meta.name || '').trim();
    if (name.length < 2 || name.length > 20) {
      throw new Error('Character name must be 2 to 20 characters.');
    }

    const builtIn = cleanId === 'boy' || cleanId === 'girl';
    const existing = this.charactersMap[cleanId];
    const enabled = meta.enabled !== false;

    if (!enabled) {
      const othersEnabled = Object.values(this.charactersMap).some((c) => c.id !== cleanId && c.enabled !== false);
      if (!othersEnabled) {
        throw new Error('At least one character must remain enabled.');
      }
    }

    await setDoc(doc(firestore, 'characters', cleanId), {
      id: cleanId,
      name,
      enabled,
      scale: Number(meta.scale) || 1.0,
      footOffset: Number(meta.footOffset) || 0,
      builtIn,
      updatedAt: serverTimestamp()
    });

    for (const [pose, pData] of Object.entries(poseMap)) {
      if (!pData || !pData.bytes) continue;
      await setDoc(doc(firestore, 'characters', cleanId, 'poses', pose), {
        pose,
        image: Bytes.fromUint8Array(pData.bytes),
        width: pData.width,
        height: pData.height,
        maxY: pData.maxY,
        updatedAt: serverTimestamp()
      });
    }

    await this.loadCharacters();
    return this.charactersMap[cleanId];
  }

  async adminDeleteCharacter(id) {
    if (id === 'boy' || id === 'girl') {
      throw new Error('Built-in characters Boy and Girl cannot be deleted.');
    }
    const othersEnabled = Object.values(this.charactersMap).some((c) => c.id !== id && c.enabled !== false);
    if (!othersEnabled) {
      throw new Error('At least one character must remain enabled.');
    }
    const poses = ['idle', 'punch', 'kick', 'block', 'win'];
    await Promise.all(poses.map((p) => deleteDoc(doc(firestore, 'characters', id, 'poses', p))));
    await deleteDoc(doc(firestore, 'characters', id));
    await this.loadCharacters();
  }

  // ===== ROOM & MATCH SYNC =====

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

  _setupRoomPresence(code, role) {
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
      } catch (e) {}
    };
    measurePing();
    this.pingTimer = setInterval(measurePing, 3000);
  }

  _attachRoomChildListeners(code) {
    const fields = [
      'status',
      'hostUid',
      'hostName',
      'guestName',
      'hostChar',
      'guestChar',
      'hostReady',
      'guestReady',
      'guestUid',
      'hostConnected',
      'guestConnected',
      'matchId',
      'rematchReady'
    ];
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

  async createRoom(rawName, char, onMetaUpdate, onConnectionChange) {
    if (this.profile && this.profile.banned) {
      throw new Error('Your account is banned from online features.');
    }
    const hostName = (rawName || 'Player').trim().slice(0, 12) || 'Player';
    const hostChar = sanitizeCharId(char);
    await this.leaveRoom();
    const uid = await this.ensureAuth();
    const code = normalizeRoomCode(generateCode(6));

    this.matchId = 1;
    this.metaCache = {
      hostUid: uid,
      hostName,
      hostChar,
      hostReady: false,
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

    this._setupRoomPresence(code, 'host');
    this._attachRoomChildListeners(code);

    return code;
  }

  async joinRoom(rawName, rawCode, char, onMetaUpdate, onConnectionChange) {
    if (this.profile && this.profile.banned) {
      throw new Error('Your account is banned from online features.');
    }
    const guestName = (rawName || 'Player').trim().slice(0, 12) || 'Player';
    const guestChar = sanitizeCharId(char);
    const code = normalizeRoomCode(rawCode);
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
    await set(ref(db, `rooms/${code}/guestChar`), guestChar);
    await set(ref(db, `rooms/${code}/guestReady`), false);
    await set(ref(db, `rooms/${code}/guestConnected`), true);
    await set(ref(db, `rooms/${code}/rematchReady/guest`), false);

    this.roomCode = code;
    this.role = 'guest';
    this.matchId = existing.matchId || 1;
    this.metaCache = {
      status: existing.status,
      hostUid: existing.hostUid,
      hostName: existing.hostName,
      hostChar: existing.hostChar || 'boy',
      hostReady: Boolean(existing.hostReady),
      guestName,
      guestChar,
      guestReady: false,
      guestUid: uid,
      hostConnected: existing.hostConnected,
      guestConnected: true,
      matchId: this.matchId,
      rematchReady: existing.rematchReady || { host: false, guest: false }
    };
    this.onMetaUpdate = onMetaUpdate;
    this.onConnectionChange = onConnectionChange;

    this._setupRoomPresence(code, 'guest');
    this._attachRoomChildListeners(code);

    return code;
  }

  async setRoomCharacter(char) {
    if (!this.roomCode || !this.role) return;
    const field = this.role === 'host' ? 'hostChar' : 'guestChar';
    await set(ref(db, `rooms/${this.roomCode}/${field}`), sanitizeCharId(char));
  }

  async setRoomReady(ready) {
    if (!this.roomCode || !this.role) return;
    const field = this.role === 'host' ? 'hostReady' : 'guestReady';
    await set(ref(db, `rooms/${this.roomCode}/${field}`), Boolean(ready));
  }

  async setRoomStatus(status) {
    if (!this.roomCode || this.role !== 'host') return;
    await set(ref(db, `rooms/${this.roomCode}/status`), status);
  }

  async setRematchReady(ready) {
    if (!this.roomCode || !this.role) return;
    await set(ref(db, `rooms/${this.roomCode}/rematchReady/${this.role}`), Boolean(ready));
  }

  async atomicRematchReset(nextMatchId, initialState) {
    if (!this.roomCode || this.role !== 'host') return;
    this.matchId = nextMatchId;
    this._recordWrite();
    await update(ref(db, `rooms/${this.roomCode}`), {
      matchId: nextMatchId,
      state: initialState,
      guestInput: null,
      'rematchReady/host': null,
      'rematchReady/guest': null
    });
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
          guestChar: null,
          guestReady: null,
          guestConnected: null,
          'rematchReady/guest': null,
          guestInput: null
        });
      }
    } catch (e) {}
  }
}

window.onlineManager = new OnlineManager();
