// ============================================================================
// audio.js — Web Audio manager. Loads the ElevenLabs-generated assets, plays
// music + one-shot SFX, and drives a looping engine + tyre-screech whose
// pitch/volume track the car. Fully defensive: any missing/failed asset is
// skipped so the game always runs.
// ============================================================================

import { AUDIO_MANIFEST } from './config.js';

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = {}; // key -> AudioBuffer (or undefined if failed)
    this.ready = false;
    this.muted = false;

    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;

    this.currentMusic = null; // {source, key}
    this.loops = {}; // key -> {source, gain, baseVol}
  }

  // Create context lazily (must follow a user gesture for autoplay policy).
  ensureContext() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 1;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 1;
    this.sfxGain.connect(this.masterGain);
  }

  async resume() {
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (_) {}
    }
  }

  // Fetch + decode every manifest asset. Never throws.
  async loadAll() {
    this.ensureContext();
    if (!this.ctx) return;
    const entries = Object.entries(AUDIO_MANIFEST);
    await Promise.all(
      entries.map(async ([key, def]) => {
        try {
          const res = await fetch(def.src);
          if (!res.ok) throw new Error('missing');
          const arr = await res.arrayBuffer();
          const buf = await this.ctx.decodeAudioData(arr);
          this.buffers[key] = buf;
        } catch (_) {
          this.buffers[key] = undefined; // degrade silently
        }
      })
    );
    this.ready = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.masterGain) {
      this.masterGain.gain.value = m ? 0 : 1;
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  // One-shot SFX.
  play(key, { volume, rate } = {}) {
    if (!this.ctx) return;
    const buf = this.buffers[key];
    if (!buf) return;
    const def = AUDIO_MANIFEST[key] || {};
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate || 1;
    const g = this.ctx.createGain();
    g.gain.value = volume != null ? volume : def.volume != null ? def.volume : 0.6;
    src.connect(g);
    g.connect(this.sfxGain);
    try {
      src.start();
    } catch (_) {}
  }

  // Music with crossfade-ish swap. Routes through musicGain.
  playMusic(key) {
    if (!this.ctx) return;
    const def = AUDIO_MANIFEST[key];
    const buf = this.buffers[key];
    // stop previous
    this.stopMusic();
    if (!buf) {
      this.currentMusic = { key, source: null };
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!(def && def.loop);
    const g = this.ctx.createGain();
    g.gain.value = def ? def.volume : 0.5;
    src.connect(g);
    g.connect(this.musicGain);
    try {
      src.start();
    } catch (_) {}
    this.currentMusic = { key, source: src, gain: g };
  }

  stopMusic() {
    if (this.currentMusic && this.currentMusic.source) {
      try {
        this.currentMusic.source.stop();
      } catch (_) {}
    }
    this.currentMusic = null;
  }

  // Start a controllable looping sound (engine, screech). Starts at vol 0.
  startLoop(key) {
    if (!this.ctx) return;
    if (this.loops[key]) return; // already running
    const buf = this.buffers[key];
    const def = AUDIO_MANIFEST[key] || {};
    if (!buf) {
      this.loops[key] = { source: null, gain: null, baseVol: def.volume || 0.5 };
      return;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g);
    g.connect(this.sfxGain);
    try {
      src.start();
    } catch (_) {}
    this.loops[key] = { source: src, gain: g, baseVol: def.volume || 0.5 };
  }

  setLoop(key, { volume, rate } = {}) {
    const l = this.loops[key];
    if (!l || !l.source) return;
    if (volume != null) l.gain.gain.value = volume;
    if (rate != null) l.source.playbackRate.value = rate;
  }

  stopLoop(key) {
    const l = this.loops[key];
    if (l && l.source) {
      try {
        l.source.stop();
      } catch (_) {}
    }
    delete this.loops[key];
  }

  stopAllLoops() {
    for (const k of Object.keys(this.loops)) this.stopLoop(k);
  }
}
