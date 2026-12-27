// Tous les fichiers dans un seul .zip, sans compression : les images le sont déjà. Les noms doivent être différents.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export const crc = bytes => { let c = -1; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
export async function zip(files, name) {
  // shortcut: format zip classique, limité à 4 Go. Passer à zip64 si quelqu'un l'atteint.
  if (files.reduce((n, f) => n + f.size, 0) > 4e9) throw new Error('Trop lourd pour un seul fichier .zip (4 Go au plus).');
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate(), parts = [], index = []; let pos = 0;
  for (const f of files) {
    const title = new TextEncoder().encode(f.name), bytes = new Uint8Array(await f.arrayBuffer());
    const info = new DataView(new ArrayBuffer(26)); [[0, 20], [2, 0x800], [6, time], [8, day], [22, title.length]].forEach(([o, v]) => info.setUint16(o, v, true)); [[10, crc(bytes)], [14, f.size], [18, f.size]].forEach(([o, v]) => info.setUint32(o, v, true)); // 0x800 : noms en UTF-8
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, pos, true); parts.push('PK\x03\x04', info, title, f); index.push('PK\x01\x02', new Uint8Array([20, 0]), info, tail, title); pos += 30 + title.length + f.size;
  }
  const size = new Blob(index).size, end = new DataView(new ArrayBuffer(18)); end.setUint16(4, files.length, true); end.setUint16(6, files.length, true); end.setUint32(8, size, true); end.setUint32(12, pos, true);
  return new File([...parts, ...index, 'PK\x05\x06', end], name, { type: 'application/zip' });
}
