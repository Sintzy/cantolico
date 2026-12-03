import assert from 'node:assert/strict';
import test from 'node:test';
import { declaredFileType, detectFileType, isPlainObjectName, MAX_FILE_BYTES, sanitizeFileName, validateUpload } from './upload-validation';

const bytes = (...parts: Array<string | number[]>) => Uint8Array.from(
  parts.flatMap((part) => (typeof part === 'string' ? [...Buffer.from(part, 'binary')] : part)),
);
const pad = (head: Uint8Array) => Uint8Array.from([...head, ...Array<number>(16).fill(0)]);

test('detects supported files from their magic bytes', () => {
  assert.equal(detectFileType(pad(bytes('%PDF-1.7')))?.mimeType, 'application/pdf');
  assert.equal(detectFileType(pad(bytes('ID3')))?.extension, 'mp3');
  assert.equal(detectFileType(pad(bytes([0xff, 0xfb, 0x90])))?.extension, 'mp3');
  assert.equal(detectFileType(pad(bytes('RIFF', [0, 0, 0, 0], 'WAVE')))?.extension, 'wav');
  assert.equal(detectFileType(pad(bytes('OggS')))?.extension, 'ogg');
  assert.equal(detectFileType(pad(bytes([0, 0, 0, 24], 'ftypM4A ')))?.extension, 'm4a');
  assert.equal(detectFileType(pad(bytes([0xff, 0xf1])))?.extension, 'aac');
});

test('rejects markup, images disguised as audio and other containers', () => {
  assert.equal(detectFileType(pad(bytes('<html><script>'))), null);
  assert.equal(detectFileType(pad(bytes('RIFF', [0, 0, 0, 0], 'WEBP'))), null);
  assert.equal(detectFileType(pad(bytes([0xff, 0xd8, 0xff, 0xe0]))), null); // JPEG
  assert.equal(detectFileType(pad(bytes([0, 0, 0, 24], 'ftypheic'))), null);
  assert.equal(detectFileType(bytes('%PDF')), null);
});

test('enforces the expected kind and size caps', () => {
  const pdf = pad(bytes('%PDF-1.7'));
  assert.equal(validateUpload(pdf, 100, 'PDF').ok, true);
  assert.equal(validateUpload(pdf, 100, 'AUDIO').ok, false);
  assert.equal(validateUpload(pdf, 0).ok, false);
  assert.equal(validateUpload(pdf, MAX_FILE_BYTES.PDF + 1).ok, false);
});

test('names never carry paths into storage', () => {
  assert.equal(sanitizeFileName('../../etc/<b>.pdf'), 'b.pdf');
  assert.equal(sanitizeFileName(''), 'ficheiro');
  assert.equal(isPlainObjectName('a.pdf'), true);
  for (const name of ['../a', 'a/b', '.metadata.json', '', 'a\\b']) assert.equal(isPlainObjectName(name), false);
  assert.equal(declaredFileType('x.M4A', 'AUDIO')?.mimeType, 'audio/mp4');
  assert.equal(declaredFileType('x.html', 'PDF'), null);
});
