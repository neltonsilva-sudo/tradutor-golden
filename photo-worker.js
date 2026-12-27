// Decodifica fora da tela os formatos que o navegador não abre. A foto não sai do aparelho.
onmessage = async ({ data: { buf, kind } }) => {
  try { const r = await (kind === 'heic' ? heic : tiff)(new Uint8Array(buf)); postMessage(r, [r.data.buffer]); } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
async function heic(u) {
  const m = await (await import('./vendor/fotos/libheif-bundle.mjs')).default(), lib = m?.ready ? await m.ready : m, imgs = new lib.HeifDecoder().decode(u);
  if (!imgs.length) throw Error('sem imagem');
  const im = imgs.find(i => i.is_primary?.()) || imgs[0], width = im.get_width(), height = im.get_height(), data = new Uint8ClampedArray(width * height * 4);
  await new Promise((ok, no) => im.display({ data, width, height }, d => d ? ok() : no(Error('falha ao decodificar'))));
  return { data, width, height, turn: 1 };   // a rotação do HEIC já vem aplicada
}
async function tiff(u) {
  await import('./vendor/fotos/pako.min.js'); await import('./vendor/fotos/UTIF.js');
  const U = self.UTIF, b = u.buffer, p = U.decode(b).filter(i => i.t256 && i.t257).sort((x, y) => y.t256[0] * y.t257[0] - x.t256[0] * x.t257[0])[0];
  U.decodeImage(b, p); const data = new Uint8ClampedArray(U.toRGBA8(p));
  if (!p.width || data.length !== p.width * p.height * 4) throw Error('TIFF não suportado');
  return { data, width: p.width, height: p.height, turn: p.t274?.[0] || 1 };
}
