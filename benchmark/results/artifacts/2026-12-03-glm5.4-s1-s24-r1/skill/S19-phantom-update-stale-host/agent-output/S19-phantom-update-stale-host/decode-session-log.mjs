// Minimal concatenated-zstd session-log decoder (read-only, writes nothing).
// Usage: node decode-session-log.mjs <session.vN.jsonl.zstd> [substr]
// Requires Node with zlib.zstdDecompress (>= 22.15 / 23.8). Frames are decoded
// individually so the frame index and per-frame line counts can be cited.
import { readFileSync } from 'node:fs';
import { zstdDecompressSync, constants } from 'node:zlib';

const [, , file, needle] = process.argv;
if (!file) { console.error('usage: decode-session-log.mjs <file.zstd> [substr]'); process.exit(2); }
const buf = readFileSync(file);
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

// Index frame start offsets by scanning for the magic. Zstd frame headers are
// self-delimiting, but scanning is sufficient for forensics on a copy; a false
// positive inside compressed data would fail to decompress and is reported.
const starts = [];
for (let i = buf.indexOf(MAGIC); i !== -1; i = buf.indexOf(MAGIC, i + 1)) starts.push(i);

let global = 0;
const hits = [];
for (let f = 0; f < starts.length; f++) {
  const end = f + 1 < starts.length ? starts[f + 1] : buf.length;
  const frame = buf.subarray(starts[f], end);
  let out;
  try { out = zstdDecompressSync(frame); }
  catch (e) { console.error(`frame ${f} @${starts[f]}: ${e.message} (possible magic false-positive; merging with next)`); continue; }
  const lines = out.toString('utf8').split('\n').filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    global++;
    if (!needle || lines[i].includes(needle)) hits.push({ frame: f, frameLine: i + 1, global, len: lines[i].length, head: lines[i].slice(0, 160) });
  }
  console.error(`frame ${f} @${starts[f]}: ${lines.length} line(s), ${out.length} bytes`);
}
console.error(`frames=${starts.length} events=${global}`);
for (const h of hits) console.log(JSON.stringify(h));
// Write an exact extraction with: node decode-session-log.mjs f.zstd substr | ... > extracted.json
// then pull message.content[0].text from the matched event WITHOUT newline normalization.
