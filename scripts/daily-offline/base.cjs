const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const project = path.resolve(__dirname, '../../../..');
const bases = [
  {
    directory: path.join(project, '07_版本安装', 'creative-flow-desktop'),
    hash: '175171d5f895f6f3d7b74c3adc321ea613109a0b20d2385492a6852bfb025550'
  },
  {
    directory: path.join(project, '02_构建与预览', '0.8.0-local.10', '20261215-01', 'Windows'),
    hash: 'b4483efe64e5c9b540384aa2f06217bb81de0a60e40451bc26d5bcb0560d03a0'
  }
];

const base = bases.find(candidate => fs.existsSync(path.join(candidate.directory, 'resources', 'app.asar')));
if (!base) throw new Error('Missing the verified installation and archived local.10 Windows runtime');
const buffer = fs.readFileSync(path.join(base.directory, 'resources', 'app.asar'));
if (createHash('sha256').update(buffer).digest('hex') !== base.hash)
  throw new Error('Base app.asar changed. Verify the dependency archive before rebuilding.');

const offset = 8 + buffer.readUInt32LE(4);
const files = JSON.parse(buffer.subarray(16, 16 + buffer.readUInt32LE(12))).files;
function read(entry) {
  const start = offset + Number(entry.offset);
  return buffer.subarray(start, start + entry.size);
}

module.exports = { directory: base.directory, files, read };
