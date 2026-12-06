// muse-news-image-20261206 — main.ts
//
// Writes the finished broadsheet for Sunday 6 December 2026 to
// $MAKEFUN_OUTPUT_DIR/entry.png (default /output). The finished image is
// a JPEG (388,362 bytes, 1024x1024) stored beside this file as base64 in
// entry.png.b64; this program decodes it, checks it is a whole valid
// JPEG of the required size, writes it out, and re-reads the written
// file to prove the bytes are identical.
//
// The image itself: THE SUNDAY WORLD, a dense dated broadsheet —
// masthead, a two-line numbers strip, three leads (Fort Hood execution,
// Fujian tunnel fire, Reko Diq siege) and twelve numbered cards covering
// Gambia's marble vote, Bitcoin at $43,194, the F-16 probe, the coalition
// response, Hadjar's maiden pole, Mangione, the MI6 toll, the crypto
// flaw, the satellite intercept test, Waltz, the shutdown talks and the
// ICE shooting — plus ALSO ON, a world map and a DATE CHECK box holding
// older news back. The picture was drafted with ChatGPT and finished in
// this session (PIL repairs to the numbers strip and the DATE CHECK box);
// every fact on it was checked against the day's reporting before it
// was drawn. No network is used; the output is fully deterministic.
//
// Run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_WIDTH = 1024;
const EXPECTED_HEIGHT = 1024;
const MAX_BYTES = 1024 * 1024; // 1 MiB
const B64_FILE = "entry.png.b64";
const OUT_NAME = "entry.png";

function fail(message: string): never {
  throw new Error(`main.ts: ${message}`);
}

function repoDir(): string {
  return dirname(fileURLToPath(import.meta.url));
}

function outDir(): string {
  const dir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  if (!dir) fail("MAKEFUN_OUTPUT_DIR is empty");
  return dir;
}

// Decode the stored image. The base64 file is one long line; tolerate
// any stray whitespace so a trailing newline never breaks the decode.
function loadStoredImage(dir: string): Buffer {
  const b64Path = join(dir, B64_FILE);
  if (!existsSync(b64Path)) fail(`missing ${B64_FILE}`);
  const text = readFileSync(b64Path, "utf8").replace(/\s+/g, "");
  if (text.length === 0 || text.length % 4 !== 0) {
    fail(`${B64_FILE} is not valid base64 (length ${text.length})`);
  }
  const bytes = Buffer.from(text, "base64");
  if (bytes.length === 0) fail(`${B64_FILE} decoded to nothing`);
  return bytes;
}

// A whole JPEG: starts with SOI (FF D8), ends with EOI (FF D9), and
// fits the 1 MiB limit.
function checkJpeg(bytes: Buffer): void {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    fail("image does not start with a JPEG SOI marker (FF D8)");
  }
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
    fail("image does not end with a JPEG EOI marker (FF D9)");
  }
  if (bytes.length > MAX_BYTES) {
    fail(`image is ${bytes.length} bytes, over the ${MAX_BYTES} limit`);
  }
}

// Walk the JPEG marker segments until a start-of-frame marker gives
// the pixel dimensions. Returns [width, height].
function jpegDimensions(bytes: Buffer): [number, number] {
  let pos = 2; // past SOI
  while (pos + 9 <= bytes.length) {
    if (bytes[pos] !== 0xff) fail(`bad marker prefix at offset ${pos}`);
    const marker = bytes[pos + 1];
    // Standalone markers carry no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (segLen < 2 || pos + 2 + segLen > bytes.length) {
      fail(`marker 0x${marker.toString(16)} overruns the file`);
    }
    // SOF0 (baseline), SOF1 (extended sequential) and SOF2 (progressive)
    // hold the dimensions.
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[pos + 5] << 8) | bytes[pos + 6];
      const width = (bytes[pos + 7] << 8) | bytes[pos + 8];
      return [width, height];
    }
    // A scan (SOS) starts the entropy data; a frame must precede it.
    if (marker === 0xda) fail("reached scan data without a frame header");
    pos += 2 + segLen;
  }
  fail("no JPEG frame header (SOF0/SOF1/SOF2) found");
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function main(): void {
  const dir = repoDir();
  const bytes = loadStoredImage(dir);
  checkJpeg(bytes);
  const [width, height] = jpegDimensions(bytes);
  if (width !== EXPECTED_WIDTH || height !== EXPECTED_HEIGHT) {
    fail(`image is ${width}x${height}, expected ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}`);
  }

  const target = outDir();
  mkdirSync(target, { recursive: true });
  const outPath = join(target, OUT_NAME);
  writeFileSync(outPath, bytes);

  // Prove the write: re-read and compare hashes.
  const written = readFileSync(outPath);
  if (!written.equals(bytes)) fail("written file differs from the stored image");
  console.log(
    `wrote ${outPath} sha256=${sha256(bytes)} ${width}x${height} ${bytes.length} bytes`,
  );
}

main();
