class SoundManager {
  constructor() {
    this.customKeys = ['punch', 'kick', 'hit', 'win'];
    this.keys = this.customKeys;
    this.assetKeys = ['start', 'half', 'combo', 'low', 'punch', 'kick', 'move', 'hit', 'lose', 'win'];
    this.voicePriority = {
      win: 6,
      lose: 6,
      low: 5,
      half: 4,
      combo: 3,
      start: 2,
      kick: 2,
      hit: 1
    };

    this.storagePrefix = 'ringRumble_sound_';
    this.muteStorageKey = 'ringRumble_muteOpponentSounds';
    this.audioModeStorageKey = 'ringRumble_audioMode';
    this.customSounds = {}; // key -> dataUrl (WAV)
    this.customBuffers = {}; // key -> decoded AudioBuffer
    this.opponentBuffers = {}; // key -> decoded AudioBuffer
    this.pendingWav = {}; // key -> { bytes: Uint8Array, dataUrl: string, buffer: AudioBuffer }

    this.buffers = {}; // default MP3 AudioBuffers
    this.loadingPromise = null;
    this.audioCtx = null;

    this.currentVoiceSource = null;
    this.currentVoicePriority = 0;
    this.voiceToken = 0;

    this.mediaRecorder = null;
    this.recordingKey = null;
    this.recordTimer = null;

    this.muteOpponentSounds = this.loadMuteSetting();
    this.audioMode = this.loadAudioMode(); // 'meme' | 'custom' | 'mix'
    this.loadFromStorage();
  }

  loadAudioMode() {
    try {
      const m = localStorage.getItem(this.audioModeStorageKey);
      return (m === 'meme' || m === 'custom' || m === 'mix') ? m : 'mix';
    } catch (e) {
      return 'mix';
    }
  }

  setAudioMode(mode) {
    if (mode !== 'meme' && mode !== 'custom' && mode !== 'mix') return;
    this.audioMode = mode;
    try {
      localStorage.setItem(this.audioModeStorageKey, mode);
    } catch (e) {}
  }

  ensureContext() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.audioCtx = new Ctx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  loadMuteSetting() {
    try {
      return localStorage.getItem(this.muteStorageKey) === 'true';
    } catch (e) {
      return false;
    }
  }

  setMuteOpponentSounds(muted) {
    this.muteOpponentSounds = Boolean(muted);
    try {
      localStorage.setItem(this.muteStorageKey, String(this.muteOpponentSounds));
    } catch (e) {}
  }

  async preloadAssets() {
    if (this.loadingPromise) return this.loadingPromise;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.loadingPromise = Promise.all(
      this.assetKeys.map(async (key) => {
        try {
          const res = await fetch(`assets/${key}.mp3`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.buffers[key] = this.trimSilence(ctx, decoded);
        } catch (e) {}
      })
    );
    return this.loadingPromise;
  }

  trimSilence(ctx, buffer, threshold = 0.015) {
    const numChannels = buffer.numberOfChannels;
    const length = buffer.length;
    const sampleRate = buffer.sampleRate;
    const padSamples = Math.floor(sampleRate * 0.025);

    let start = length;
    let end = 0;

    for (let ch = 0; ch < numChannels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        if (Math.abs(data[i]) >= threshold) {
          if (i < start) start = i;
          break;
        }
      }
      for (let i = length - 1; i >= 0; i--) {
        if (Math.abs(data[i]) >= threshold) {
          if (i > end) end = i;
          break;
        }
      }
    }

    if (start >= end) return buffer;
    const trimmedStart = Math.max(0, start - padSamples);
    const trimmedEnd = Math.min(length, end + padSamples);
    const newLength = trimmedEnd - trimmedStart;
    if (newLength <= 0 || newLength >= length - Math.floor(sampleRate * 0.05)) {
      return buffer;
    }

    const trimmed = ctx.createBuffer(numChannels, newLength, sampleRate);
    for (let ch = 0; ch < numChannels; ch++) {
      trimmed.getChannelData(ch).set(buffer.getChannelData(ch).subarray(trimmedStart, trimmedEnd));
    }
    return trimmed;
  }

  // Convert any AudioBuffer to mono 16 kHz 16-bit PCM WAV (max 3s) for Android & iPhone compatibility
  async convertToMono16kWav(decodedBuffer) {
    const targetRate = 16000;
    const maxDuration = Math.min(3.0, decodedBuffer.duration);
    const frameCount = Math.max(1, Math.floor(maxDuration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);

    const src = offline.createBufferSource();
    src.buffer = decodedBuffer;
    src.connect(offline.destination);
    src.start(0, 0, maxDuration);

    const rendered = await offline.startRendering();
    const samples = rendered.getChannelData(0);

    const wavBuffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(wavBuffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, samples.length * 2, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }

    return {
      bytes: new Uint8Array(wavBuffer),
      buffer: rendered
    };
  }

  bytesToDataUrl(bytes) {
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return `data:audio/wav;base64,${btoa(binary)}`;
  }

  async decodeBytesToBuffer(bytes) {
    const ctx = this.ensureContext();
    if (!ctx || !bytes || !bytes.length) return null;
    const copy = bytes.slice().buffer;
    return ctx.decodeAudioData(copy);
  }

  loadFromStorage() {
    for (const key of this.customKeys) {
      try {
        const val = localStorage.getItem(this.storagePrefix + key);
        if (val) this.customSounds[key] = val;
      } catch (e) {}
    }
  }

  hasCustom(key) {
    return Boolean(this.customSounds[key]);
  }

  hasPending(key) {
    return Boolean(this.pendingWav[key]);
  }

  saveLocalCustom(key, dataUrl, buffer = null) {
    try {
      localStorage.setItem(this.storagePrefix + key, dataUrl);
      this.customSounds[key] = dataUrl;
      if (buffer) this.customBuffers[key] = buffer;
      delete this.pendingWav[key];
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'Audio clip is too large for browser storage.' };
    }
  }

  deleteCustom(key) {
    delete this.customSounds[key];
    delete this.customBuffers[key];
    delete this.pendingWav[key];
    try {
      localStorage.removeItem(this.storagePrefix + key);
    } catch (e) {}
  }

  clearOpponentSounds() {
    this.opponentBuffers = {};
  }

  async setOpponentSoundBytes(key, bytes) {
    try {
      const buf = await this.decodeBytesToBuffer(bytes);
      if (buf) this.opponentBuffers[key] = buf;
    } catch (e) {
      // Fall back to default sound if decode fails
    }
  }

  stopAllVoices() {
    this.voiceToken += 1;
    if (this.currentVoiceSource) {
      try {
        if (this.currentVoiceSource.stop) this.currentVoiceSource.stop();
        if (this.currentVoiceSource.pause) this.currentVoiceSource.pause();
      } catch (e) {}
      this.currentVoiceSource = null;
    }
    this.currentVoicePriority = 0;
  }

  _playBuffer(buf, vol = 0.9, onEnded = null) {
    const ctx = this.ensureContext();
    if (!ctx || !buf) {
      if (onEnded) onEnded();
      return null;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(ctx.destination);
    if (onEnded) src.onended = onEnded;
    src.start();
    return src;
  }

  // Play overlapping SFX (punch, move), respecting Meme / Custom / Mix mode
  playSfx(key, isOpponent = false) {
    const mode = this.audioMode;
    const playMeme = () => {
      if (this.buffers[key]) {
        this._playBuffer(this.buffers[key], key === 'move' ? 0.55 : 0.8);
      } else {
        this._playFallbackFile(key);
      }
    };

    if (isOpponent) {
      if (this.muteOpponentSounds || mode === 'meme') {
        playMeme();
        return;
      }
      const hasOpp = Boolean(this.opponentBuffers[key]);
      if (mode === 'custom') {
        if (hasOpp) this._playBuffer(this.opponentBuffers[key], 0.9);
        else playMeme();
        return;
      }
      // 'mix' mode: play both opponent custom + meme
      if (hasOpp) this._playBuffer(this.opponentBuffers[key], 0.72);
      playMeme();
      return;
    }

    if (mode === 'meme') {
      playMeme();
      return;
    }

    const hasLocalCustom = Boolean(this.customBuffers[key] || this.customSounds[key]);
    const playLocalCustom = (vol = 0.9) => {
      if (this.customBuffers[key]) this._playBuffer(this.customBuffers[key], vol);
      else if (this.customSounds[key]) this._playCustomAudio(key, null);
    };

    if (mode === 'custom') {
      if (hasLocalCustom) playLocalCustom(0.9);
      else playMeme();
      return;
    }

    // 'mix' mode: play both custom + meme
    if (hasLocalCustom) playLocalCustom(0.72);
    playMeme();
  }

  // Play single-channel voice clip respecting priority and Meme / Custom / Mix mode
  playVoice(key, onEnded = null, isOpponent = false) {
    const prio = this.voicePriority[key] || 1;
    if (this.currentVoiceSource && prio <= this.currentVoicePriority) {
      return false;
    }

    this.stopAllVoices();
    const token = this.voiceToken;
    this.currentVoicePriority = prio;

    const finish = () => {
      if (this.voiceToken !== token) return;
      this.currentVoiceSource = null;
      this.currentVoicePriority = 0;
      if (onEnded) onEnded();
    };

    const mode = this.audioMode;

    if (isOpponent) {
      const oppBuf = (!this.muteOpponentSounds && this.opponentBuffers[key]) ? this.opponentBuffers[key] : null;
      if (mode === 'meme' || this.muteOpponentSounds || !oppBuf) {
        if (this.buffers[key]) {
          this.currentVoiceSource = this._playBuffer(this.buffers[key], 0.95, finish);
          return true;
        }
      } else if (mode === 'custom') {
        this.currentVoiceSource = this._playBuffer(oppBuf, 0.95, finish);
        return true;
      } else {
        // 'mix': layer opponent custom + meme
        this._playBuffer(oppBuf, 0.7);
        if (this.buffers[key]) {
          this.currentVoiceSource = this._playBuffer(this.buffers[key], 0.75, finish);
          return true;
        }
      }
    } else {
      const hasLocalCustom = Boolean(this.customBuffers[key] || this.customSounds[key]);
      if (mode === 'meme' || !hasLocalCustom) {
        if (this.buffers[key]) {
          this.currentVoiceSource = this._playBuffer(this.buffers[key], 0.95, finish);
          return true;
        }
      } else if (mode === 'custom') {
        if (this.customBuffers[key]) {
          this.currentVoiceSource = this._playBuffer(this.customBuffers[key], 0.95, finish);
          return true;
        }
        const audio = this._playCustomAudio(key, finish);
        if (audio) {
          this.currentVoiceSource = audio;
          return true;
        }
      } else {
        // 'mix': layer local custom + meme
        if (this.customBuffers[key]) this._playBuffer(this.customBuffers[key], 0.7);
        else if (this.customSounds[key]) this._playCustomAudio(key, null);
        if (this.buffers[key]) {
          this.currentVoiceSource = this._playBuffer(this.buffers[key], 0.75, finish);
          return true;
        }
      }
    }

    try {
      const audio = new Audio(`assets/${key}.mp3`);
      audio.volume = 0.95;
      audio.onended = finish;
      audio.onerror = finish;
      this.currentVoiceSource = audio;
      audio.play().catch(finish);
      return true;
    } catch (e) {
      finish();
      return false;
    }
  }

  playPreview(key) {
    if (this.pendingWav[key] && this.pendingWav[key].buffer) {
      this._playBuffer(this.pendingWav[key].buffer, 0.95);
      return;
    }
    this.play(key);
  }

  play(key) {
    if (key === 'punch' || key === 'move') {
      this.playSfx(key, false);
    } else {
      this.playVoice(key, null, false);
    }
  }

  _playCustomAudio(key, onEnded) {
    try {
      const audio = new Audio(this.customSounds[key]);
      audio.volume = 0.9;
      if (onEnded) {
        audio.onended = onEnded;
        audio.onerror = onEnded;
      }
      audio.play().catch(() => {
        if (onEnded) onEnded();
      });
      return audio;
    } catch (e) {
      return null;
    }
  }

  _playFallbackFile(key) {
    try {
      const audio = new Audio(`assets/${key}.mp3`);
      audio.volume = 0.85;
      audio.play().catch(() => {});
    } catch (e) {}
  }

  async startRecording(key, onDone, onError) {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.stopRecording();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const ctx = this.ensureContext();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      this.mediaRecorder = recorder;
      this.recordingKey = key;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        clearTimeout(this.recordTimer);
        stream.getTracks().forEach((t) => t.stop());
        this.recordingKey = null;
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const arr = await blob.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          const { bytes, buffer } = await this.convertToMono16kWav(decoded);
          if (bytes.length > 153600) {
            onError('Recorded audio exceeds 150 KB limit.');
            return;
          }
          const dataUrl = this.bytesToDataUrl(bytes);
          this.pendingWav[key] = { bytes, dataUrl, buffer };
          onDone();
        } catch (err) {
          onError('Failed to process recorded audio.');
        }
      };

      recorder.start();
      this.recordTimer = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 3000);
    } catch (err) {
      this.recordingKey = null;
      onError('Microphone permission denied. Please allow mic access in your browser.');
    }
  }

  stopRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.stop();
    }
  }

  async uploadFile(key, file, onDone, onError) {
    if (!file) return;
    try {
      const ctx = this.ensureContext();
      const arr = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      const { bytes, buffer } = await this.convertToMono16kWav(decoded);
      if (bytes.length > 153600) {
        onError('Audio exceeds 150 KB limit.');
        return;
      }
      const dataUrl = this.bytesToDataUrl(bytes);
      this.pendingWav[key] = { bytes, dataUrl, buffer };
      onDone();
    } catch (err) {
      onError('Could not decode that audio file.');
    }
  }
}

window.soundManager = new SoundManager();
