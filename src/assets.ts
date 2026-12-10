import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { type Liquid } from 'liquidjs';

// Static files' URLs carry a hash of their content, so nginx and browsers can cache them for
// as long as they like and still never serve a stale stylesheet: changed content, changed URL.
//
//   {{ '/css/style.css' | asset }}  →  /css/style.css?v=1a2b3c4d
//
// (A bridge until the front end gets a real build: Tailwind's CLI doesn't fingerprint.)

export const publicDir = path.resolve(import.meta.dirname, '..', 'public');

// cache: keep each file's hash once read (Live); without it, edits show at once (Dev)
export const assetVersioner = ({ root = publicDir, cache = true } = {}) => {
  const known = new Map<string, string>();
  return (urlPath: string): string => {
    let version = cache ? known.get(urlPath) : undefined;
    if (version === undefined) {
      const file = path.join(root, urlPath);
      if (!file.startsWith(root + path.sep)) {
        return urlPath; // outside public/: not ours to version
      }
      try {
        version = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8);
      } catch {
        return urlPath; // not there (yet): unversioned, and asked again next time
      }
      if (cache) known.set(urlPath, version);
    }
    return `${urlPath}?v=${version}`;
  };
};

export const registerAssetFilter = (engine: Liquid, version: (urlPath: string) => string = assetVersioner()) => {
  engine.registerFilter('asset', version);
};
