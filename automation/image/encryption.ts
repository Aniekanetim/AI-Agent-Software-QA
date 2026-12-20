import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { digest } from '../shared/store.js';

function outside(root: string, file: string) {
  const path = relative(realpathSync(root), file);
  if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) return;
  throw new Error('Keep the recovery key outside the project.');
}

function keyPath() {
  return resolve(process.env.QA_IMAGE_KEY_FILE || resolve(homedir(), '.qa-image-keys', 'recovery.key'));
}

export function generateKey(root: string) {
  const file = keyPath();
  outside(root, file);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  outside(root, resolve(realpathSync(dirname(file)), basename(file)));
  writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 });
  return { file, next: 'Back up this key separately before setup. Losing it makes recovery impossible.' };
}

export function recoveryKey(root: string) {
  const file = keyPath();
  if (!existsSync(file)) throw new Error('Missing recovery key. Supply your original key or run image keygen for a new image.');
  outside(root, realpathSync(file));
  if (!lstatSync(file).isFile() || lstatSync(file).nlink !== 1) throw new Error('Use a regular recovery key file without links.');
  const key = readFileSync(file);
  if (key.length !== 32) throw new Error('Invalid recovery key file.');
  return key;
}

// Each record has a fresh 96-bit nonce, a 128-bit authentication tag and ciphertext.
// The authenticated catalog binds file paths to the exact encrypted objects in this snapshot.
function seal(key: Buffer, label: string, bytes: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from('qa-image-v1:' + label));
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}

function open(key: Buffer, label: string, bytes: Buffer) {
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from('qa-image-v1:' + label));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
  } catch {
    throw new Error('Image authentication failed. Check the recovery key and snapshot integrity.');
  }
}

type Entry = { path: string; hash: string; object: string };
function blob(dir: string, name: string) {
  const result = spawnSync('git', ['--git-dir', dir, 'cat-file', 'blob', 'HEAD:' + name], { windowsHide: true, maxBuffer: 110 * 1024 * 1024 });
  if (result.status !== 0) throw new Error('Missing encrypted image data. Use a fresh repository for legacy plaintext images.');
  return result.stdout;
}

function catalog(dir: string, key: Buffer) {
  const data = blob(dir, 'catalog.bin');
  const entries = JSON.parse(open(key, 'catalog', data).toString()) as Entry[];
  return { data, entries };
}

export function stageEncrypted(root: string, dir: string, files: string[], key: Buffer, hasHead: boolean) {
  const prior = hasHead ? catalog(dir, key) : null;
  const previous = new Map(prior?.entries.map(entry => [entry.path, entry]));
  const entries: Entry[] = [];
  const temp = mkdtempSync(resolve(dir, 'encrypted-'));
  try {
    for (const path of files) {
      const bytes = readFileSync(resolve(root, path));
      const hash = digest(bytes);
      const old = previous.get(path);
      const encrypted = old?.hash === hash ? blob(dir, old.object) : seal(key, path, bytes);
      const object = digest(encrypted);
      if (old?.hash === hash && object !== old.object) throw new Error('Image object integrity check failed.');
      writeFileSync(resolve(temp, object), encrypted);
      entries.push({ path, hash, object });
    }
    const json = JSON.stringify(entries);
    writeFileSync(resolve(temp, 'catalog.bin'), prior && JSON.stringify(prior.entries) === json ? prior.data : seal(key, 'catalog', Buffer.from(json)));
    // Never run git add against the plaintext project, even when retrying a failed snapshot.
    for (const args of [['read-tree', '--empty'], ['add', '-f', '--', '.']]) {
      const result = spawnSync('git', ['--git-dir', dir, '--work-tree', temp, ...args], { cwd: temp, windowsHide: true });
      if (result.status !== 0) throw new Error('Could not stage the encrypted image.');
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export function unpack(root: string, dir: string, key: Buffer) {
  if (readdirSync(root).some(name => name !== '.git') || !lstatSync(dir).isDirectory())
    throw new Error('Use a fresh git clone --no-checkout in an empty directory.');
  const { entries } = catalog(dir, key);
  const temp = mkdtempSync(resolve(root, 'restore-'));
  try {
    for (const { path, object, hash } of entries) {
      if (!/^[a-f0-9]{64}$/.test(object) || path.split('/').some(part => !part || /^\.git$/i.test(part) || part === '.' || part === '..' || /[\\:]/.test(part)))
        throw new Error('Invalid encrypted image path.');
      const bytes = blob(dir, object);
      if (digest(bytes) !== object) throw new Error('Image object integrity check failed.');
      const plain = open(key, path, bytes);
      if (digest(plain) !== hash) throw new Error('Invalid image content.');
      const target = resolve(temp, path);
      mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
      writeFileSync(target, plain, { flag: 'wx', mode: 0o600 });
    }
    for (const name of readdirSync(temp)) renameSync(resolve(temp, name), resolve(root, name));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
