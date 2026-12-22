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
    this.customSounds = {};
    this.buffers = {};
    this.loadingPromise = null;
    this.audioCtx = null;

    this.currentVoiceSource = null;
    this.currentVoicePriority = 0;
    this.voiceToken = 0;

    this.mediaRecorder = null;
    this.recordingKey = null;
    this.recordTimer = null;

    this.loadFromStorage();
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
        } catch (e) {
          // Fallback to synth/HTMLAudio if decode fails
        }
      })
    );
    return this.loadingPromise;
  }

  // Trim leading and trailing silence from an AudioBuffer
  trimSilence(ctx, buffer, threshold = 0.015) {
    const numChannels = buffer.numberOfChannels;
    const length = buffer.length;
    const sampleRate = buffer.sampleRate;
    const padSamples = Math.floor(sampleRate * 0.025); // 25ms gentle padding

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
      const src = buffer.getChannelData(ch);
      const dst = trimmed.getChannelData(ch);
      dst.set(src.subarray(trimmedStart, trimmedEnd));
    }
    return trimmed;
  }

  loadFromStorage() {
    for (const key of this.customKeys) {
      try {
        const val = localStorage.getItem(this.storagePrefix + key);
        if (val) this.customSounds[key] = val;
      } catch (e) {
        // Ignore storage read errors
      }
    }
  }

  hasCustom(key) {
    return Boolean(this.customSounds[key]);
  }

  saveCustom(key, dataUrl) {
    try {
      localStorage.setItem(this.storagePrefix + key, dataUrl);
      this.customSounds[key] = dataUrl;
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'Audio file is too large for browser storage. Try a shorter clip.' };
    }
  }

  resetSound(key) {
    delete this.customSounds[key];
    try {
      localStorage.removeItem(this.storagePrefix + key);
    } catch (e) {
      // Ignore
    }
  }

  stopAllVoices() {
    this.voiceToken += 1;
    if (this.currentVoiceSource) {
      try {
        if (this.currentVoiceSource.stop) this.currentVoiceSource.stop();
        if (this.currentVoiceSource.pause) this.currentVoiceSource.pause();
      } catch (e) {
        // Ignore already-stopped source
      }
      this.currentVoiceSource = null;
    }
    this.currentVoicePriority = 0;
  }

  // Play overlapping SFX (punch, move)
  playSfx(key) {
    if (this.customSounds[key]) {
      this._playCustomAudio(key, false);
      return;
    }
    const ctx = this.ensureContext();
    const buf = this.buffers[key];
    if (ctx && buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = key === 'move' ? 0.55 : 0.85;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      return;
    }
    this._playFallbackFileOrSynth(key);
  }

  // Play single-channel voice clip respecting priority: win/lose > low > half > combo > kick > hit
  playVoice(key, onEnded) {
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

    if (this.customSounds[key]) {
      const audio = this._playCustomAudio(key, true, finish);
      if (audio) {
        this.currentVoiceSource = audio;
        return true;
      }
    }

    const ctx = this.ensureContext();
    const buf = this.buffers[key];
    if (ctx && buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 0.95;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = finish;
      this.currentVoiceSource = src;
      src.start();
      return true;
    }

    // Fallback to HTMLAudio if buffer isn't decoded yet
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

  // Used by Sound Customizer Test button
  play(key) {
    if (key === 'punch' || key === 'move') {
      this.playSfx(key);
    } else {
      this.playVoice(key);
    }
  }

  _playCustomAudio(key, trackAsVoice, onEnded) {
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

  _playFallbackFileOrSynth(key) {
    try {
      const audio = new Audio(`assets/${key}.mp3`);
      audio.volume = 0.85;
      audio.play().catch(() => {});
    } catch (e) {
      // Ignore
    }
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      this.mediaRecorder = recorder;
      this.recordingKey = key;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        clearTimeout(this.recordTimer);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const res = this.saveCustom(key, reader.result);
          this.recordingKey = null;
          if (res.ok) onDone();
          else onError(res.error);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      this.recordTimer = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 3000);
    } catch (err) {
      onError('Microphone permission denied or unavailable.');
    }
  }

  stopRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.stop();
    }
  }

  uploadFile(key, file, onDone, onError) {
    if (!file) return;
    if (file.size > 1024 * 1024) {
      onError('Please choose a short sound file under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = this.saveCustom(key, reader.result);
      if (res.ok) onDone();
      else onError(res.error);
    };
    reader.onerror = () => onError('Failed to read audio file.');
    reader.readAsDataURL(file);
  }
}

window.soundManager = new SoundManager();
