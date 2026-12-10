import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { assetVersioner } from './assets.js';

describe('asset URLs', () => {
  let base: string;
  let root: string;
  const write = (rel: string, content: string) => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), content);
  };

  beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), 'assets-'));
    root = path.join(base, 'public');
    mkdirSync(root);
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it('carry a hash of the content', () => {
    write('css/style.css', 'a');
    const asset = assetVersioner({ root });
    // sha256("a") starts ca978112
    expect(asset('/css/style.css')).toBe('/css/style.css?v=ca978112');
  });

  it('change when the content does (Dev), or keep the first hash (Live)', () => {
    write('css/style.css', 'a');
    const dev = assetVersioner({ root, cache: false });
    const live = assetVersioner({ root, cache: true });
    const before = dev('/css/style.css');
    expect(live('/css/style.css')).toBe(before);
    write('css/style.css', 'b');
    expect(dev('/css/style.css')).not.toBe(before);
    expect(live('/css/style.css')).toBe(before);
  });

  it('leave missing files unversioned, and pick them up once they exist', () => {
    const asset = assetVersioner({ root });
    expect(asset('/vendor/x.js')).toBe('/vendor/x.js');
    write('vendor/x.js', 'a');
    expect(asset('/vendor/x.js')).toBe('/vendor/x.js?v=ca978112');
  });

  it('never read outside the public directory', () => {
    write('../outside.txt', 'a');
    const asset = assetVersioner({ root });
    expect(asset('/../outside.txt')).toBe('/../outside.txt');
  });
});
