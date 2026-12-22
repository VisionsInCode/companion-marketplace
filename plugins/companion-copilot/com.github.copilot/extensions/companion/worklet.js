// Microphone capture: downsample to 16 kHz mono 16-bit PCM and post 100 ms chunks.
class Pcm16Capture extends AudioWorkletProcessor {
    constructor() {
        super();
        this.step = sampleRate / 16000; // input samples per output sample
        this.pos = 0;
        this.sum = 0;
        this.count = 0;
        this.energy = 0;
        this.out = new Int16Array(1600);
        this.len = 0;
    }

    process(inputs) {
        const ch = inputs[0]?.[0];
        if (!ch) return true;
        for (let i = 0; i < ch.length; i++) {
            this.sum += ch[i];
            this.count++;
            if (++this.pos < this.step) continue;
            this.pos -= this.step;
            const v = this.sum / this.count;
            this.sum = 0;
            this.count = 0;
            this.energy += v * v;
            this.out[this.len++] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
            if (this.len === this.out.length) {
                const rms = Math.sqrt(this.energy / this.len);
                this.port.postMessage({ pcm: this.out.buffer, rms }, [this.out.buffer]);
                this.out = new Int16Array(1600);
                this.len = 0;
                this.energy = 0;
            }
        }
        return true;
    }
}

registerProcessor("pcm16-capture", Pcm16Capture);
