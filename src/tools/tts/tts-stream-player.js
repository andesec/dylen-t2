// Schedules a short window of PCM while retaining the original chunks for WAV export.
// Only scheduled chunks get AudioBuffers; speed changes reschedule from the audible position.
export class StreamPlayer {
  constructor({ speed, volume, onUpdate, onEnded }) {
    this.context = new AudioContext();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 256;
    this.gain = this.context.createGain();
    this.gain.gain.value = volume;
    this.gain.connect(this.analyser);
    this.analyser.connect(this.context.destination);
    this.speed = speed;
    this.onUpdate = onUpdate;
    this.onEnded = onEnded;
    this.chunks = [];
    this.sources = new Set();
    this.duration = 0;
    this.offset = 0;
    this.anchor = this.context.currentTime;
    this.nextIndex = 0;
    this.nextOffset = 0;
    this.scheduledUntil = 0;
    this.paused = false;
    this.finished = false;
    this.disposed = false;
    this.lastUpdate = -1;
    this.timer = setInterval(() => this.tick(), 40);
  }

  get position() {
    if (this.paused) return this.offset;
    return Math.min(this.scheduledUntil, this.offset + Math.max(0, this.context.currentTime - this.anchor) * this.speed);
  }

  async resume() {
    await this.context.resume();
    if (this.disposed) return;
    this.anchor = this.context.currentTime;
    this.paused = false;
    this.tick();
  }

  pause() {
    this.offset = this.position;
    this.paused = true;
    this.resetSchedule();
  }

  setSpeed(speed) {
    this.offset = this.position;
    this.speed = speed;
    this.resetSchedule();
    this.tick();
  }

  setVolume(volume) {
    this.gain.gain.setValueAtTime(volume, this.context.currentTime);
  }

  append(pcm, sampleRate) {
    if (this.disposed) return;
    if (this.sampleRate !== undefined && this.sampleRate !== sampleRate) {
      throw new Error('Stream sample rate changed during generation');
    }
    this.sampleRate = sampleRate;
    this.chunks.push({ pcm, start: this.duration });
    this.duration += pcm.length / sampleRate;
    this.tick();
  }

  complete() {
    this.finished = true;
    this.tick();
  }

  resetSchedule() {
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.nextIndex = this.chunks.findIndex(({ pcm, start }) => start + pcm.length / this.sampleRate > this.offset);
    if (this.nextIndex < 0) this.nextIndex = this.chunks.length;
    this.nextOffset = this.nextIndex < this.chunks.length ? this.offset - this.chunks[this.nextIndex].start : 0;
    this.scheduledUntil = this.offset;
    this.anchor = this.context.currentTime;
  }

  tick() {
    if (this.disposed) return;
    const position = this.position;
    if (!this.paused) {
      // A generation gap must not advance the audio position through silence.
      if (position >= this.scheduledUntil) {
        this.offset = position;
        this.anchor = this.context.currentTime;
      }
      while (this.nextIndex < this.chunks.length && (this.scheduledUntil - position) / this.speed < 0.4) {
        const { pcm } = this.chunks[this.nextIndex];
        const buffer = this.context.createBuffer(1, pcm.length, this.sampleRate);
        buffer.copyToChannel(pcm, 0);
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = this.speed;
        source.connect(this.gain);
        this.sources.add(source);
        source.onended = () => {
          this.sources.delete(source);
          source.disconnect();
        };
        const when = this.anchor + (this.scheduledUntil - this.offset) / this.speed;
        source.start(Math.max(this.context.currentTime, when), this.nextOffset);
        this.scheduledUntil += buffer.duration - this.nextOffset;
        this.nextOffset = 0;
        this.nextIndex++;
      }
    }
    if (this.context.currentTime - this.lastUpdate >= 0.1) {
      this.lastUpdate = this.context.currentTime;
      this.onUpdate(position, this.duration);
    }
    if (this.finished && !this.paused && this.nextIndex === this.chunks.length && this.sources.size === 0) {
      clearInterval(this.timer);
      this.onEnded();
    }
  }

  async toWavBlob(signal) {
    if (!this.sampleRate || this.duration === 0) throw new Error('No audio');
    const count = this.chunks.reduce((sum, { pcm }) => sum + pcm.length, 0);
    const bytes = new ArrayBuffer(44 + count * 2);
    const view = new DataView(bytes);
    const word = (offset, value) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    word(0, 'RIFF');
    view.setUint32(4, 36 + count * 2, true);
    word(8, 'WAVE');
    word(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, this.sampleRate, true);
    view.setUint32(28, this.sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    word(36, 'data');
    view.setUint32(40, count * 2, true);
    let offset = 44;
    let sinceYield = 0;
    for (const { pcm } of this.chunks) {
      signal.throwIfAborted();
      for (const value of pcm) {
        const sample = Math.max(-1, Math.min(1, value));
        view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
        offset += 2;
      }
      sinceYield += pcm.length;
      if (sinceYield >= 262144) {
        await new Promise(resolve => setTimeout(resolve, 0));
        sinceYield = 0;
      }
    }
    signal.throwIfAborted();
    return new Blob([bytes], { type: 'audio/wav' });
  }

  dispose() {
    if (this.disposed) return;
    this.paused = true;
    this.resetSchedule();
    this.disposed = true;
    clearInterval(this.timer);
    this.chunks = [];
    return this.context.close();
  }
}
