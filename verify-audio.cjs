const puppeteer = require('puppeteer-core');
const launcher = puppeteer.default || puppeteer;

/**
 * Renders each music track offline (exactly like the engine's sequencer does)
 * and measures its spectral character.
 *
 * Chiptune "noise" is driven by:
 *   - harsh waveforms (sawtooth has the most high-frequency energy)
 *   - notes that overlap (bass + lead + previous notes still ringing)
 *   - a fast tempo stacking more notes per second
 *
 * We measure RMS loudness, crest factor (spikiness) and the share of energy
 * above 2 kHz (harshness).
 */
(async () => {
  const browser = await launcher.launch({
    headless: 'new', executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2' });

  const tracks = await page.evaluate(async () => {
    // Reproduce the track table from src/utils/audio.ts.
    const TRACKS = {
      '1-1': { bass:[131,0,196,0,262,0,196,0,175,0,220,0,262,0,196,0], lead:[523,659,784,1047,784,1047,0,0,659,659,659,0,523,659,784,0], tempo:140, wave:'square', bassWave:'triangle', bassVolume:0.07, leadVolume:0.045 },
      '1-2': { bass:[98,98,0,110,98,0,130,0,147,147,130,110,98,0,82,98], lead:[196,0,262,0,196,0,330,0,392,0,330,0,262,0,196,0], tempo:115, wave:'triangle', bassWave:'square', bassVolume:0.07, leadVolume:0.04 },
      '1-3': { bass:[196,0,262,0,330,0,262,0,220,0,294,0,330,0,294,0], lead:[784,880,1047,1175,1319,0,1047,1319,698,784,880,1047,1175,0,880,1175], tempo:130, wave:'sine', bassWave:'triangle', bassVolume:0.06, leadVolume:0.05 },
      '1-4': { bass:[147,147,0,165,147,0,147,0,139,147,139,116,110,116,130,0], lead:[294,0,330,0,294,0,277,0,330,349,330,0,277,0,233,0], tempo:155, wave:'sawtooth', bassWave:'square', bassVolume:0.06, leadVolume:0.04 },
      '1-5': { bass:[175,0,220,0,262,0,220,0,196,0,247,0,294,0,247,0], lead:[523,587,698,0,784,698,587,0,494,587,698,0,784,0,698,587], tempo:132, wave:'square', bassWave:'triangle', bassVolume:0.07, leadVolume:0.045 },
      '1-6': { bass:[147,0,165,0,196,0,165,0,139,0,165,0,196,0,175,0], lead:[349,440,523,587,698,0,587,698,330,392,440,523,587,0,523,587], tempo:112, wave:'sine', bassWave:'sine', bassVolume:0.07, leadVolume:0.05 },
      '1-7': { bass:[165,165,0,185,165,0,220,0,196,196,0,175,165,0,147,165], lead:[392,0,440,0,523,0,440,0,494,0,523,0,440,0,392,0], tempo:124, wave:'triangle', bassWave:'triangle', bassVolume:0.07, leadVolume:0.045 },
      '1-8': { bass:[110,0,110,0,116,0,110,0,98,0,110,0,116,0,130,116], lead:[330,0,277,0,330,392,0,330,0,262,0,294,0,330,0,0], tempo:150, wave:'sawtooth', bassWave:'sawtooth', bassVolume:0.06, leadVolume:0.045 }
    };

    const render = async (def) => {
      const sampleRate = 44100;
      const stepDur = 60 / def.tempo / 2;
      const bars = 4;
      const totalSteps = bars * Math.max(def.bass.length, def.lead.length);
      const duration = totalSteps * stepDur;
      const ctx = new OfflineAudioContext(2, Math.ceil(sampleRate * duration), sampleRate);

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0.45;
      musicGain.connect(ctx.destination);

      for (let step = 0; step < totalSteps; step++) {
        const t = step * stepDur;
        const bassNote = def.bass[step % def.bass.length];
        const leadNote = def.lead[step % def.lead.length];

        if (bassNote > 0) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.connect(g); g.connect(musicGain);
          osc.type = def.bassWave;
          osc.frequency.setValueAtTime(bassNote, t);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(def.bassVolume, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.9);
          osc.start(t); osc.stop(t + stepDur);
        }
        if (leadNote > 0) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.connect(g); g.connect(musicGain);
          osc.type = def.wave;
          osc.frequency.setValueAtTime(leadNote, t);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(def.leadVolume, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.85);
          osc.start(t); osc.stop(t + stepDur);
        }
      }

      const buf = await ctx.startRendering();
      const data = buf.getChannelData(0);

      // Time-domain stats.
      let sumSq = 0, peak = 0;
      for (let i = 0; i < data.length; i++) {
        sumSq += data[i] * data[i];
        if (Math.abs(data[i]) > peak) peak = Math.abs(data[i]);
      }
      const rms = Math.sqrt(sumSq / data.length);
      const crest = peak / (rms || 1);

      // Spectral stats via a simple DFT on a few windows (Goertzel-lite:
      // we count energy in bands using a naive FFT over 2048 samples).
      const N = 2048;
      const bandEdges = [0, 200, 500, 1000, 2000, 4000, 8000, 16000];
      const bandEnergy = new Array(bandEdges.length - 1).fill(0);
      let windows = 0;

      for (let off = 0; off + N < data.length; off += N * 4) {
        const re = new Float64Array(N), im = new Float64Array(N);
        for (let i = 0; i < N; i++) re[i] = data[off + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
        // Radix-2 FFT
        for (let i = 1, j = 0; i < N; i++) {
          let bit = N >> 1;
          for (; j & bit; bit >>= 1) j ^= bit;
          j ^= bit;
          if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
        }
        for (let len = 2; len <= N; len <<= 1) {
          const ang = -2 * Math.PI / len;
          for (let i = 0; i < N; i += len) {
            for (let k = 0; k < len / 2; k++) {
              const c = Math.cos(ang * k), s = Math.sin(ang * k);
              const ur = re[i + k], ui = im[i + k];
              const vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s;
              const vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c;
              re[i + k] = ur + vr; im[i + k] = ui + vi;
              re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
            }
          }
        }
        const binHz = sampleRate / N;
        for (let b = 0; b < bandEnergy.length; b++) {
          const f0 = bandEdges[b], f1 = bandEdges[b + 1];
          const i0 = Math.max(1, Math.floor(f0 / binHz));
          const i1 = Math.min(N / 2 - 1, Math.ceil(f1 / binHz));
          for (let i = i0; i <= i1; i++) bandEnergy[b] += re[i] * re[i] + im[i] * im[i];
        }
        windows++;
      }

      const totalE = bandEnergy.reduce((a, b) => a + b, 0) || 1;
      const hfE = bandEnergy.slice(4).reduce((a, b) => a + b, 0);
      const bands = bandEnergy.map(e => +(e / totalE).toFixed(3));

      return {
        rms: +rms.toFixed(4),
        peak: +peak.toFixed(4),
        crest: +crest.toFixed(2),
        hfRatio: +(hfE / totalE).toFixed(4),
        bands
      };
    };

    const out = {};
    for (const [name, def] of Object.entries(TRACKS)) {
      out[name] = await render(def);
    }
    return out;
  });

  console.log('\n=== Track spectral analysis ===');
  console.log('track   wave(bass/lead)  rms     crest   hfRatio  bands');
  const waveOf = {
    '1-1': 'tri/sq', '1-2': 'sq/tri', '1-3': 'tri/sin', '1-4': 'sq/saw',
    '1-5': 'tri/sq', '1-6': 'sin/sin', '1-7': 'tri/tri', '1-8': 'saw/saw'
  };
  for (const [name, r] of Object.entries(tracks)) {
    console.log(
      `${name.padEnd(7)} ${(waveOf[name] || '').padEnd(14)} ` +
      `${String(r.rms).padEnd(7)} ${String(r.crest).padEnd(7)} ` +
      `${String(r.hfRatio).padEnd(8)} ${r.bands.join(' ')}`
    );
  }

  const e4 = tracks['1-4'];
  console.log('\n=== Diagnosis ===');
  console.log(`1-4 (endless) hfRatio = ${e4.hfRatio}  crest = ${e4.crest}  rms = ${e4.rms}`);
  const others = Object.entries(tracks).filter(([k]) => k !== '1-4');
  const avgHf = others.reduce((a, [, r]) => a + r.hfRatio, 0) / others.length;
  const avgCrest = others.reduce((a, [, r]) => a + r.crest, 0) / others.length;
  console.log(`other tracks avg hfRatio = ${avgHf.toFixed(4)}  avg crest = ${avgCrest.toFixed(2)}`);
  console.log(`1-4 is ${(e4.hfRatio / avgHf).toFixed(2)}x harsher than average`);

  await browser.close();
})();
