// Abre qualquer foto que der: primeiro o navegador, depois os decodificadores do app.
const MAX = 720;
export const ACCEPT = 'image/*,.heic,.heif,.hif,.tif,.tiff,.dng,.cr2,.nef,.arw,.orf,.rw2';
export function kindOf(u) {   // pelo conteúdo, não pelo nome: foto do iPhone às vezes vem com extensão errada
  const s = (a, b) => String.fromCharCode(...u.subarray(a, b));
  if (s(4, 8) === 'ftyp' && /heic|heix|heim|heis|hevc|hevx|mif1|msf1/.test(s(8, 40))) return 'heic';
  if (/^(II\*\0|MM\0\*|IIRO|IIU\0)/.test(s(0, 4))) return 'tiff';
  return '';
}
const viaImg = async f => { const url = URL.createObjectURL(f); try { const i = new Image(); i.src = url; await i.decode(); const w = i.naturalWidth || 720, h = i.naturalHeight || 720; return { src: i, w, h, turn: 1 }; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); } };
const viaBitmap = async f => { const b = await createImageBitmap(f); return { src: b, w: b.width, h: b.height, turn: 1 }; };
const viaWorker = (u, kind) => new Promise((ok, no) => {
  const w = new Worker('./photo-worker.js', { type: 'module' }), t = setTimeout(() => end(no, Error('demorou demais')), 60000), end = (f, v) => { clearTimeout(t); w.terminate(); f(v); };
  w.onerror = e => end(no, Error(e.message)); w.onmessage = async ({ data: d }) => { if (d.error) return end(no, Error(d.error)); try { const b = await createImageBitmap(new ImageData(d.data, d.width, d.height)); end(ok, { src: b, w: d.width, h: d.height, turn: d.turn }); } catch (e) { end(no, e); } };
  const c = u.slice(); w.postMessage({ buf: c.buffer, kind }, [c.buffer]);
});
// Foto RAW de câmera traz uma prévia JPG dentro: usa a maior.
async function viaPreview(u) {
  const le = u[0] === 0x49, v = new DataView(u.buffer, u.byteOffset, u.length); let turn = 1;
  try { const o = v.getUint32(4, le), n = v.getUint16(o, le); for (let i = 0; i < n; i++) if (v.getUint16(o + 2 + i * 12, le) === 274) turn = v.getUint16(o + 10 + i * 12, le); } catch {}
  const at = []; for (let i = 0; i < u.length - 3; i++) if (u[i] === 0xFF && u[i + 1] === 0xD8 && u[i + 2] === 0xFF) at.push(i);
  let best = null; for (const i of at.slice(0, 12)) try { const r = await viaBitmap(new Blob([u.subarray(i)], { type: 'image/jpeg' })); if (!best || r.w * r.h > best.w * best.h) best = r; } catch {}
  if (!best || best.w < 200) throw Error('sem prévia'); return { ...best, turn: turn > 4 && best.h > best.w ? 1 : turn };   // já em pé: não gira de novo
}
export async function openPhoto(f) {
  if (!f.size) throw Error('vazio');
  const u = new Uint8Array(await f.arrayBuffer()), k = kindOf(u), raw = k === 'tiff' && /\.(dng|cr2|nef|arw|orf|rw2|pef|srw)$/i.test(f.name || '');
  const ways = [() => viaBitmap(f), () => viaImg(f)]; if (raw) ways.unshift(() => viaPreview(u)); if (k) ways.push(() => viaWorker(u, k)); if (k === 'tiff' && !raw) ways.push(() => viaPreview(u));
  let r, err; for (const w of ways) try { r = await w(); if (r.w && r.h) break; } catch (e) { err = e; r = null; }
  if (!r) throw err || Error('formato');
  // Reduz a 720 px e regrava em JPG: cabe no aparelho e descarta os dados de localização.
  const side = r.turn > 4, k2 = Math.min(1, MAX / Math.max(r.w, r.h)), w = Math.max(1, Math.round(r.w * k2)), h = Math.max(1, Math.round(r.h * k2)), c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h;
  const x = c.getContext('2d'); x.fillStyle = '#fff8e8'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
  const T = { 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w] }[r.turn]; if (T) x.setTransform(...T);
  x.drawImage(r.src, 0, 0, w, h); r.src.close?.(); return c.toDataURL('image/jpeg', .82);
}
