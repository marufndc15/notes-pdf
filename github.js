// Where the notes are kept. Everything the page knows about GitHub is in this file, so that the notes
// can move to another place, such as Cloudflare R2, by writing another one with the same functions.

import { readCatalog, writeCatalog } from './library.js';

const CATALOG = 'catalog.json';
const FILE = '100644';
const TRIES = 5;

/** kind: token, rights, limit, offline, server, catalog, cancelled, helper or other. */
export class StoreError extends Error {
  constructor(kind, message = kind, waitSeconds = 0) {
    super(message);
    this.kind = kind;
    this.waitSeconds = waitSeconds;
  }

  /** Whether trying again after a while can help. */
  get passes() {
    return ['limit', 'offline', 'server'].includes(this.kind);
  }
}

export class GitHubStore {
  #latest = null;

  constructor({ api, owner, repo }, token, startCatalog) {
    this.root = `${api}/repos/${owner}/${repo}`;
    this.token = token;
    this.startCatalog = startCatalog;
  }

  /** Fails when the token is wrong or may not write. An empty file that nothing points at shows that. */
  async check() {
    await this.#json('POST', '/git/blobs', { content: '', encoding: 'utf-8' });
  }

  /** Goes on with another token, for when the old one has run out. */
  use(token) {
    this.token = token;
  }

  /** Gives { library, usedBytes }. */
  async load() {
    const repo = await this.#json('GET', '');
    this.branch = repo.default_branch;
    await this.#readLatest();
    return { library: this.#latest.library, usedBytes: repo.size * 1024 };
  }

  /** The library when somebody else has changed it, such as the app, or null when it is still the same. */
  async changed() {
    const ref = await this.#json('GET', `/git/ref/heads/${this.branch}`);
    if (ref.object.sha === this.#latest.commit) return null;
    await this.#readLatest();
    return this.#latest.library;
  }

  /** Stores the contents of one file. It is not in the repo until a save says where it belongs. */
  async upload(bytes, { signal, onProgress }) {
    const expected = await blobSha(bytes);
    const body = JSON.stringify({ content: toBase64(bytes), encoding: 'base64' });
    const { sha } = await this.#json('POST', '/git/blobs', body, { signal, onProgress });
    if (sha !== expected) throw new StoreError('server', 'The file arrived damaged');
    return { sha, size: bytes.length };
  }

  /**
   * Makes a change, given as a function from library to library, and returns the new library. When
   * somebody else saved in the meantime, the change is made again on what they saved.
   */
  async save(message, change) {
    for (let i = 1; ; i++) {
      const { commit, tree, library } = this.#latest;
      const next = change(library);
      const entries = differences(library, next);
      if (!entries.length) return library;

      const newTree = await this.#json('POST', '/git/trees', { base_tree: tree, tree: entries });
      const newCommit = await this.#json('POST', '/git/commits', { message, tree: newTree.sha, parents: [commit] });
      try {
        await this.#json('PATCH', `/git/refs/heads/${this.branch}`, { sha: newCommit.sha });
        this.#latest = { commit: newCommit.sha, tree: newTree.sha, library: { ...next, hasCatalog: true } };
        return this.#latest.library;
      } catch (error) {
        // Without an answer, it is not known whether it worked. Looking at the repo tells.
        if (error.status !== 422 && error.status !== 409) {
          if (error.passes) await this.#readLatest().catch(() => {});
          throw error;
        }
        if (i === TRIES) throw new StoreError('server', 'Somebody else keeps saving');
        await new Promise((resolve) => setTimeout(resolve, 500 * i));
        await this.#readLatest();
      }
    }
  }

  async #readLatest() {
    const ref = await this.#json('GET', `/git/ref/heads/${this.branch}`);
    const commit = await this.#json('GET', `/git/commits/${ref.object.sha}`);
    const list = await this.#json('GET', `/git/trees/${commit.tree.sha}?recursive=1`);
    if (list.truncated) throw new StoreError('other', 'The repo has too many files');

    const files = new Map(list.tree.filter((file) => file.type === 'blob')
      .map((file) => [file.path, { sha: file.sha, size: file.size }]));
    const listed = files.get(CATALOG);
    files.delete(CATALOG);
    const catalog = listed ? await this.#catalog(listed.sha) : this.startCatalog;
    const library = { catalog, files, hasCatalog: !!listed };
    this.#latest = { commit: ref.object.sha, tree: commit.tree.sha, library };
  }

  async #catalog(sha) {
    const { content } = await this.#json('GET', `/git/blobs/${sha}`);
    try {
      const bytes = Uint8Array.from(atob(content.replace(/\s/g, '')), (c) => c.charCodeAt(0));
      return readCatalog(new TextDecoder().decode(bytes));
    } catch (error) {
      throw new StoreError('catalog', error.message);
    }
  }

  #json(method, path, body, { signal, onProgress } = {}) {
    const text = body && typeof body !== 'string' ? JSON.stringify(body) : body;
    return send(method, this.root + path, text, { token: this.token, signal, onProgress });
  }
}

/**
 * One request to GitHub, with text or a file as [body]. This is not fetch(), because that cannot tell
 * how much of an upload has gone.
 */
export function send(method, url, body, { token, signal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new StoreError('cancelled'));
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    signal?.addEventListener('abort', stop);
    // GitHub lets browsers keep an answer for a minute. The time in the address makes each one new.
    const fresh = method === 'GET' ? `${url.includes('?') ? '&' : '?'}t=${Date.now()}` : '';
    request.open(method, url + fresh);
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    if (body instanceof Blob) {
      request.setRequestHeader('Content-Type', 'application/octet-stream');
    } else {
      request.setRequestHeader('Accept', 'application/vnd.github+json');
      request.setRequestHeader('X-GitHub-Api-Version', '2022-11-28');
      if (body) request.setRequestHeader('Content-Type', 'application/json');
    }
    if (onProgress) request.upload.onprogress = (event) => onProgress(event.loaded / event.total);
    request.onloadend = () => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(new StoreError('cancelled'));
      if (request.status >= 200 && request.status < 300) {
        try {
          return resolve(JSON.parse(request.responseText));
        } catch {
          return reject(new StoreError('server', 'GitHub sent something unreadable'));
        }
      }
      return reject(errorFrom(request));
    };
    request.send(body);
  });
}

function errorFrom(request) {
  const { status, responseText } = request;
  const wait = Number(request.getResponseHeader('Retry-After')) || 0;
  const usedUp = request.getResponseHeader('X-RateLimit-Remaining') === '0' || /rate limit/i.test(responseText);
  const kind = status === 0 ? 'offline'
    : status === 401 ? 'token'
      : status === 429 || (status === 403 && (wait || usedUp)) ? 'limit'
        : status === 403 || status === 404 ? 'rights'
          : status === 408 || status >= 500 ? 'server' : 'other';
  const error = new StoreError(kind, `${status} ${responseText.slice(0, 200)}`, wait);
  error.status = status;
  return error;
}

/** What Git has to be told to get from one library to the next. */
function differences(before, after) {
  const entries = [];
  for (const [path, { sha }] of after.files) {
    if (before.files.get(path)?.sha !== sha) entries.push({ path, mode: FILE, type: 'blob', sha });
  }
  for (const path of before.files.keys()) {
    if (!after.files.has(path)) entries.push({ path, mode: FILE, type: 'blob', sha: null });
  }
  const content = writeCatalog(after.catalog);
  if (content !== writeCatalog(before.catalog) || (entries.length && !before.hasCatalog)) {
    entries.push({ path: CATALOG, mode: FILE, type: 'blob', content });
  }
  return entries;
}

/** The name Git gives a file, made from its contents. */
async function blobSha(bytes) {
  const start = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(start.length + bytes.length);
  all.set(start);
  all.set(bytes, start.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64();
  const step = 0x8000 - (0x8000 % 3);
  let text = '';
  for (let i = 0; i < bytes.length; i += step) text += btoa(String.fromCharCode(...bytes.subarray(i, i + step)));
  return text;
}
