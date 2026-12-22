// Standalone child. Do not import application configuration or connect to the database.
import sharp from 'sharp';
import { crc32 } from 'node:zlib';

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid image');
}

function png(data: Buffer) {
  check(data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')));
  let pixels = false;
  for (let i = 8; i < data.length;) {
    const size = data.readUInt32BE(i);
    const end = i + 8 + size;
    const tag = data.toString('latin1',i+4,i+8);
    check(end + 4 <= data.length && crc32(data.subarray(i+4,end)) === data.readUInt32BE(end));
    check((i === 8) === (tag === 'IHDR'));
    check(!['acTL','fcTL','fdAT'].includes(tag));
    i = end + 4;
    if (tag === 'IDAT') pixels = true;
    if (tag === 'IEND') return check(pixels && !size && i === data.length);
  }
  check(false);
}

// Walk length-delimited segments and entropy-coded scans. Do not mistake
// embedded thumbnail bytes, stuffed FF or restart markers for end of image.
function jpeg(data: Buffer) {
  check(data.readUInt16BE(0) === 0xffd8);
  let scan = false, frames = 0, i = 2;
  while (i < data.length) {
    if (scan) i = data.indexOf(255,i);
    check(i >= 0 && data[i++] === 255);
    while (data[i] === 255) i++;
    const code = data[i++];
    if (scan && (code === 0 || (code >= 0xd0 && code <= 0xd7))) continue;
    if (code === 0xd9) return check(frames === 1 && i === data.length);
    check(code !== 0xd8 && code > 0);
    const size = data.readUInt16BE(i);
    check(size >= 2 && i + size <= data.length);
    if (code === 0xe2) check(data.toString('latin1',i+2,i+6) !== 'MPF\0');
    if ([0xc0,0xc1,0xc2].includes(code)) frames++;
    scan = code === 0xda;
    i += size;
  }
  check(false);
}

async function processImage() {
  const [format,w,h,max] = process.argv.slice(2);
  const width = Number(w), height = Number(h), limit = Number(max);
  sharp.cache(false);
  sharp.concurrency(1);
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = Buffer.concat(chunks);
  check(input.length && input.length <= limit);
  async function inspect(bytes: Buffer) {
    if (format === 'png') png(bytes);
    else jpeg(bytes);
    const image = sharp(bytes,{ limitInputPixels:width*height, failOn:'warning', sequentialRead:true });
    const meta = await image.metadata();
    check(meta.format === format && (meta.pages ?? 1) === 1 && !meta.delay);
    check(meta.width > 0 && meta.height > 0 && meta.width <= width && meta.height <= height);
    check(meta.autoOrient.width <= width && meta.autoOrient.height <= height);
    return image;
  }
  const image = (await inspect(input)).autoOrient().toColourspace('srgb');
  const canonical = format === 'png' ? image.png({ compressionLevel:6, palette:false })
    : image.jpeg({ quality:88, progressive:false });
  const { data, info } = await canonical.toBuffer({resolveWithObject:true});
  if (data.length > limit) { process.exitCode = 3; return; }
  const result = await (await inspect(data)).metadata();
  check(!result.exif && !result.xmp && !result.iptc && !result.icc);
  check(info.width === result.width && info.height === result.height);
  const header = Buffer.alloc(4);
  header.writeUInt16BE(info.width);
  header.writeUInt16BE(info.height,2);
  process.stdout.write(header);
  process.stdout.write(data);
}

processImage().catch(() => { process.exitCode = 2; });
