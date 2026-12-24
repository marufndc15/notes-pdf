// Where the contents of the notes are kept: as files of GitHub releases, which may be big and have no
// limit in total. Everything the page knows about releases is in this file, so that the files can move
// to another place, such as Cloudflare R2, by writing another one with the same functions.
// docs/STORAGE.md describes the move.

import { StoreError, send } from './github.js';

const TAG = 'notes-';
const MOST = 950; // GitHub allows 1000 files in a release
const UNPROCESSABLE = 422;
const MOST_FOR_CLOUDFLARE = 94 * 1024 * 1024; // it takes 100 million bytes at most

export class ReleaseFiles {
  /**
   * @param relay passes uploads on to GitHub, which does not take them from a web page (relay/worker.js)
   * @param bigRelay does the same for big files, on the owner's own computer (relay/local.mjs)
   */
  constructor({ api, owner, repo, relay, bigRelay, storage }, token) {
    this.root = `${api}/repos/${owner}/${repo}`;
    this.relay = relay;
    this.bigRelay = bigRelay;
    this.storage = storage;
    this.token = token;
  }

  /** Fails when a file of this size needs the program on the owner's computer, and that is not running. */
  async makeSure(size) {
    if (!isBig(size)) return;
    try {
      const answer = await fetch(this.bigRelay);
      if (!answer.ok) throw new Error(answer.status);
    } catch (error) {
      throw new StoreError('helper', error.message);
    }
  }

  /**
   * Stores one file and tells where it is. The file is for everybody from then on, but no app knows of
   * it until the catalog names it.
   *
   * @param keys the files that the catalog names now
   */
  async put(parts, keys, { signal, onProgress } = {}) {
    const file = new Blob(parts);
    const sha256 = hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    const relay = isBig(file.size) ? this.bigRelay : this.relay;
    const first = fullest(keys);
    for (let number = first; ; number++) {
      const release = await this.#release(number);
      // A new name each time: after a lost answer the old one may be taken by half a file.
      const name = `n-${crypto.randomUUID().replaceAll('-', '')}.npdf`;
      let asset;
      try {
        asset = await send('POST', `${relay}/${release}?name=${name}`, file, { token: this.token, signal, onProgress });
      } catch (error) {
        // The release may be full, because files that are no longer in use count too.
        if (error.status !== UNPROCESSABLE || number > first) throw error;
        continue;
      }
      if (asset.state !== 'uploaded' || asset.size !== file.size || asset.digest !== `sha256:${sha256}`) {
        throw new StoreError('server', 'The file arrived damaged');
      }
      return { key: `${TAG}${number}/${name}`, size: file.size, sha256 };
    }
  }

  /** The id of a release. The first file that needs one makes it. */
  async #release(number) {
    const tag = TAG + number;
    const options = { token: this.token };
    try {
      return (await send('GET', `${this.root}/releases/tags/${tag}`, null, options)).id;
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    const about = { tag_name: tag, name: tag, body: 'The encrypted notes of the app.' };
    return (await send('POST', `${this.root}/releases`, JSON.stringify(about), options)).id;
  }
}

/** Whether a file is too big for the relay on Cloudflare. */
export const isBig = (size) => size > MOST_FOR_CLOUDFLARE;

/** The number of the release to go on with, going by the files that are in use. */
function fullest(keys) {
  const counts = new Map();
  for (const key of keys) {
    const number = Number(key.match(/^notes-(\d+)\//)?.[1]);
    if (number) counts.set(number, (counts.get(number) ?? 0) + 1);
  }
  const last = Math.max(1, ...counts.keys());
  return (counts.get(last) ?? 0) < MOST ? last : last + 1;
}

const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
