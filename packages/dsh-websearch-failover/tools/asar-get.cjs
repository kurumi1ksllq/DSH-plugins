#!/usr/bin/env node
// Read one file out of an Electron app.asar without extracting it.
//   node asar-get.cjs /dsh/node_modules/@deepseek-ai/dsh-web/lib/index.js
//   node asar-get.cjs --list "/dsh/node_modules/@deepseek-ai/dsh-web/"
//   ASAR=E:/other/app.asar node asar-get.cjs /path/inside/asar
const fs = require('fs');

const ASAR = process.env.ASAR || 'E:/DeepSeekHarness/resources/app.asar';
const target = process.argv[2];
if (!target) {
  console.error('usage: node asar-get.cjs <path-inside-asar | --list <prefix>>');
  process.exit(2);
}

const fd = fs.openSync(ASAR, 'r');
const head = Buffer.alloc(16);
fs.readSync(fd, head, 0, 16, 0);
const headerSize = head.readUInt32LE(12);
// #338 review: the size comes from the file, so a corrupt or hostile asar could
// ask for a huge allocation. Bound it by the real file size before allocating.
const fileSize = fs.fstatSync(fd).size;
if (headerSize <= 0 || headerSize > fileSize - 16) {
  console.error(`invalid asar header size ${headerSize} (file is ${fileSize} bytes)`);
  fs.closeSync(fd);
  process.exit(1);
}
const headerBuf = Buffer.alloc(headerSize);
const headerRead = fs.readSync(fd, headerBuf, 0, headerSize, 16);
if (headerRead !== headerSize) {
  console.error(`short read of asar header: ${headerRead}/${headerSize} bytes`);
  fs.closeSync(fd);
  process.exit(1);
}
const tree = JSON.parse(headerBuf.toString('utf8'));
// #338: the header is a pickle — uint32 sizes + JSON + zero padding to a
// 4-byte boundary. `16 + headerSize` ignored the padding, so every read started
// 1-3 bytes early and the tool still exited 0.
const base = 16 + Math.ceil(headerSize / 4) * 4;

function walk(node, prefix, out) {
  for (const key of Object.keys(node.files || {})) {
    const child = node.files[key];
    const path = `${prefix}/${key}`;
    if (child.files) walk(child, path, out);
    else out.push(path);
  }
  return out;
}

if (target === '--list') {
  const prefix = (process.argv[3] || '/').replace(/\/+$/, '');
  const all = walk(tree, '', []);
  for (const path of all.filter((p) => p.startsWith(prefix))) console.log(path);
  fs.closeSync(fd);
  process.exit(0);
}

let node = tree;
for (const part of target.split('/').filter(Boolean)) {
  node = node?.files?.[part];
  if (!node) {
    console.error(`not found in asar: ${target}`);
    fs.closeSync(fd);
    process.exit(1);
  }
}
if (node.files) {
  console.error(`${target} is a directory; use --list ${target}/`);
  fs.closeSync(fd);
  process.exit(1);
}
const buf = Buffer.alloc(node.size);
const read = fs.readSync(fd, buf, 0, node.size, base + parseInt(node.offset));
fs.closeSync(fd);
if (read !== node.size) {
  console.error(`short read: ${read}/${node.size} bytes (offset ${node.offset})`);
  process.exit(1);
}
process.stdout.write(buf.toString('utf8'));
