// Computes every sound off the main thread and hands them over one by one.
import { INSTRUMENTS, SFX } from './synth';

const post = (key: string, buf: Float32Array) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ key, buf }, [buf.buffer as ArrayBuffer]);
const r = Math.random;
// one take of everything first, so the first press has its sounds; variations follow
const all = Object.entries(SFX);
for (const [name, s] of all) post('s:' + name, s.make(r));
for (const [name, ins] of Object.entries(INSTRUMENTS)) for (const n of ins.notes) post(`i:${name}:${n}`, ins.make(r, n));
self.postMessage({ key: 'music' });
for (const [name, s] of all) for (let i = 1; i < s.n; i++) post('s:' + name, s.make(r));
