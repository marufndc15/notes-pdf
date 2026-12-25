// What the page does. How it looks is in view.js.

import { Component, h, render } from './vendor/preact.js';
import { config } from './config.js';
import { firstPage } from './cover.js';
import { GitHubStore, StoreError } from './github.js';
import {
  addExam, addFolder, addNote, countIn, editExam, editFolder, editNote, foldersIn, hasNote, isWithin, moveExamUp,
  moveFolderUp, newExam, newFile, newFolder, notesOf, pathTo, readCatalog, removeFolder, removeNote, removePlace,
  replaceNote, restoreFolder, restoreNote, show, storedKeys,
} from './library.js';
import { ReleaseFiles } from './releases.js';
import { readLock, seal, sealedSize } from './seal.js';
import { bn, titleOf } from './text.js';
import { Page } from './view.js';

const LARGEST_MB = config.relay ? 1000 : 100; // GitHub takes twice that, but the browser needs room for it
const UNDO_TIME = 12_000;
const WAITS = [2, 5, 15, 30, 60]; // seconds before each new try
const LOOK_TIME = 15_000; // between two looks at what the app has changed
const TOKEN = 'notes-upload-token';

const PROBLEMS = {
  token: 'GitHub এই token নিচ্ছে না। হয় ভুল, নয়তো মেয়াদ শেষ। নতুন token দিন।',
  rights: 'এই token দিয়ে লেখা যাচ্ছে না। Token বানানোর সময় notes-pdf repo আর Contents: Read and write বাছতে হবে।',
  limit: 'GitHub একটু থামতে বলছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
  offline: 'GitHub-এ পৌঁছানো যাচ্ছে না। Internet দেখে আবার চেষ্টা করুন।',
  server: 'GitHub এখন ঠিকমতো সাড়া দিচ্ছে না। একটু পরে আবার চেষ্টা করুন।',
  catalog: 'Repo-র catalog.json ফাইলে ভুল আছে। সেটা ঠিক না হলে এই page কিছু লিখবে না, যাতে কিছু মুছে না যায়।',
};
PROBLEMS.helper = 'বড় PDF-এর জন্য কম্পিউটারে "Big PDF helper" চালু করুন, তারপর আবার তুলুন। Browser অনুমতি চাইলে Allow দিন। ফোনে থাকলে Prepora অ্যাপ থেকে তুলুন।';
PROBLEMS.moved = 'নোট রাখার জায়গা বদলে গেছে। Page-টা refresh করে আবার চেষ্টা করুন।';
const describe = (error) => PROBLEMS[error.kind] ?? `কিছু একটা ভুল হয়েছে: ${error.message}`;

const memory = {
  get: () => { try { return localStorage.getItem(TOKEN); } catch { return null; } },
  set: (token) => { try { localStorage.setItem(TOKEN, token); } catch { /* asks again next time */ } },
  clear: () => { try { localStorage.removeItem(TOKEN); } catch { /* nothing was kept */ } },
};

let nextId = 1;

class App extends Component {
  state = {
    stage: 'setup', // setup, loading, failed or ready
    problem: '',
    base: null, // the library as it is on GitHub
    pending: [], // changes that are not on GitHub yet, in order: { id, message, change, done, drop }
    saveProblem: '',
    usedBytes: 0,
    queue: [],
    exam: '',
    subject: '', // the path of the chosen folder inside the exam, such as "Bangla/Class-9"
    also: [],
    removed: null, // the last note or folder that was deleted: { name, putBack }
  };

  // Changes are quick to follow each other, and setState is late: this has the newest state.
  now = this.state;

  set(change) {
    this.now = { ...this.now, ...change };
    this.setState(this.now);
  }

  componentDidMount() {
    window.addEventListener('beforeunload', (event) => {
      if (this.isBusy() || this.now.pending.length) event.preventDefault();
    });
    window.addEventListener('online', () => this.now.saveProblem && this.save());
    // A PDF that is dropped beside the folder would otherwise open in place of this page.
    for (const name of ['dragover', 'drop']) window.addEventListener(name, (event) => event.preventDefault());
    setInterval(this.look, LOOK_TIME);
    document.addEventListener('visibilitychange', this.look);
    const token = memory.get();
    if (token) this.connect(token);
  }

  // The token

  connect = async (token) => {
    this.set({ stage: 'loading', problem: '' });
    try {
      if (!this.store) {
        const start = await (await fetch('start-catalog.json')).text();
        this.store = new GitHubStore(config, token, readCatalog(start));
      }
      this.store.use(token);
      this.storage = config.relay ? new ReleaseFiles(config, token) : null;
      await this.store.check();
      memory.set(token);
      const { library, usedBytes } = await this.store.load();
      this.set({ stage: 'ready', base: library, usedBytes });
      this.choose(this.now.exam, this.now.subject);
      this.save();
    } catch (error) {
      const wrongToken = ['token', 'rights'].includes(error.kind);
      if (wrongToken) memory.clear();
      this.set({ stage: wrongToken ? 'setup' : 'failed', problem: describe(error) });
    }
  };

  tryAgain = () => {
    const token = memory.get() ?? this.store?.token;
    if (token) this.connect(token);
    else this.set({ stage: 'setup' });
  };

  changeToken = () => {
    memory.clear();
    this.set({ stage: 'setup', problem: '' });
  };

  // Changes. They show at once, and go to GitHub one after another.

  library() {
    return this.now.pending.reduce((library, { change }) => change(library), this.now.base);
  }

  /** Settles when the change is on GitHub, or fails when the owner gave up on it. */
  change(message, change) {
    const saved = new Promise((done, drop) => {
      this.set({ pending: [...this.now.pending, { id: nextId++, message, change, done, drop }] });
    });
    saved.catch(() => {});
    if (!this.now.saveProblem) this.save();
    return saved;
  }

  save = async () => {
    if (this.isSaving) return;
    this.isSaving = true;
    this.set({ saveProblem: '' });
    try {
      while (this.now.pending.length) {
        const [first] = this.now.pending;
        const base = await this.persist(() => this.store.save(first.message, first.change));
        this.set({ base, pending: this.now.pending.slice(1) });
        first.done(base);
      }
    } catch (error) {
      this.set({ saveProblem: describe(error) });
    } finally {
      this.isSaving = false;
    }
  };

  /** Shows what was changed in the app or in another tab. Saving waits for it, so that neither gets an old list. */
  look = async () => {
    if (document.hidden || this.isSaving || this.now.stage !== 'ready' || this.now.saveProblem) return;
    this.isSaving = true;
    try {
      const base = await this.store.changed();
      if (base) {
        this.set({ base });
        this.choose(this.now.exam, this.now.subject);
      }
    } catch {
      // The next look, or the next change, tells.
    } finally {
      this.isSaving = false;
    }
    if (this.now.pending.length) this.save();
  };

  dropChanges = () => {
    const { pending } = this.now;
    this.set({ pending: [], saveProblem: '' });
    pending.forEach(({ drop }) => drop(new StoreError('cancelled')));
    this.choose(this.now.exam, this.now.subject);
  };

  /** Tries again for a while when the internet is gone or GitHub is busy. */
  async persist(action, signal, onWait = () => {}) {
    for (const seconds of WAITS) {
      try {
        return await action();
      } catch (error) {
        if (!error.passes) throw error;
        onWait(describe(error));
        await pause(Math.min(120, Math.max(seconds, error.waitSeconds)), signal);
        onWait('');
      }
    }
    return action();
  }

  // Exams and their folders

  /** Goes to an exam and one of its folders, or to the nearest or the first ones if these are not there. */
  choose = (examId, subjectId) => {
    const { catalog } = this.library();
    const exam = (catalog.exams.find((e) => e.id === examId) ?? catalog.exams[0])?.id ?? '';
    const known = pathTo(catalog, exam, subjectId ?? '').map((folder) => folder.id).join('/');
    const subject = known || (foldersIn(catalog, exam)[0]?.id ?? '');
    const same = exam === this.now.exam && subject === this.now.subject;
    this.set({ exam, subject, also: same ? this.now.also : [] });
  };

  addExam = (name) => {
    const known = this.library().catalog.exams.find((exam) => exam.name === name);
    if (known) return this.choose(known.id);
    const exam = newExam(this.library(), name);
    this.change(`Add the exam ${exam.id}`, addExam(exam));
    return this.choose(exam.id);
  };

  /** Adds a folder to the exam, or inside its folder [outer], and goes there. */
  addFolder = (outer, name) => {
    const { exam } = this.now;
    const inside = (id) => (outer ? `${outer}/${id}` : id);
    const known = foldersIn(this.library().catalog, exam, outer).find((folder) => folder.name === name);
    if (known) return this.choose(exam, inside(known.id));
    const folder = newFolder(this.library(), exam, outer, name);
    this.change(`Add the folder ${exam}/${inside(folder.id)}`, addFolder(exam, outer, folder));
    return this.choose(exam, inside(folder.id));
  };

  editExam = (id, change) => this.change(`Change the exam ${id}`, editExam(id, change));
  moveExamUp = (id) => this.change(`Move the exam ${id}`, moveExamUp(id));
  editFolder = (exam, path, change) => this.change(`Change the folder ${exam}/${path}`, editFolder(exam, path, change));
  moveFolderUp = (exam, path) => this.change(`Move the folder ${exam}/${path}`, moveFolderUp(exam, path));

  /** Turns an exam or a folder on or off in the app, for everybody. */
  show = (place, isShown) => this.change(`${isShown ? 'Show' : 'Hide'} ${place}`, show(place, isShown));

  /** Whether an exam or folder can go: nothing is in it, and nothing is on its way there. */
  isEmpty = (notes, examId, path) =>
    countIn(notes, examId, path) === 0 && !this.isUploadingTo(path ? `${examId}/${path}` : examId);

  isUploadingTo = (outer) =>
    this.now.queue.some((item) => item.status === 'up' && item.places.some((place) => isWithin(place, outer)));

  removePlace = (exam, path) => {
    this.change(`Remove ${path ? `the folder ${exam}/${path}` : `the exam ${exam}`}`, removePlace(exam, path));
    this.choose(this.now.exam, this.now.subject);
  };

  toggleAlso = (place) => {
    const { also } = this.now;
    this.set({ also: also.includes(place) ? also.filter((p) => p !== place) : [...also, place] });
  };

  // Uploading

  isBusy = () => this.now.queue.some((item) => item.status === 'up');

  edit = (id, change) =>
    this.set({ queue: this.now.queue.map((item) => (item.id === id ? { ...item, ...change } : item)) });

  addFiles = async (files) => {
    const items = await Promise.all(Array.from(files, async (file) =>
      ({ id: nextId++, file, title: titleOf(file.name), sent: 0, ...(await inspect(file)) })));
    const isHere = ({ file }) => this.now.queue.some((other) => other.status !== 'done' &&
      other.file.name === file.name && other.file.size === file.size && other.file.lastModified === file.lastModified);
    this.set({ queue: [...this.now.queue.filter((q) => q.status !== 'done'), ...items.filter((i) => !isHere(i))] });
  };

  replace = async (note, file) => {
    const checked = await inspect(file);
    const item = { id: nextId++, file, title: note.title, sent: 0, replaces: note, places: note.places, ...checked };
    if (item.status === 'ready') Object.assign(item, { status: 'up', target: newFile(note.places[0]) });
    this.set({ queue: [...this.now.queue, item] });
    this.run();
  };

  upload = () => {
    const { exam, subject, also } = this.now;
    const main = `${exam}/${subject}`;
    this.set({
      also: [],
      queue: this.now.queue.map((item) => (item.status !== 'ready' ? item : {
        ...item, status: 'up', title: item.title.trim() || titleOf(item.file.name), places: [main, ...also], target: newFile(main),
      })),
    });
    this.run();
  };

  uploadAgain = (id) => {
    this.edit(id, { status: 'up', sent: 0, note: '' });
    this.run();
  };

  takeOut = (id) => {
    if (this.current?.id === id) this.current.stopper.abort();
    this.set({ queue: this.now.queue.filter((item) => item.id !== id) });
  };

  /** Uploads what is waiting, one PDF at a time. */
  async run() {
    if (this.isRunning) return;
    this.isRunning = true;
    const screen = await navigator.wakeLock?.request('screen').catch(() => null);
    for (let item; (item = this.now.queue.find((q) => q.status === 'up'));) {
      const stopper = new AbortController();
      this.current = { id: item.id, stopper };
      try {
        await this.send(item, stopper.signal);
        this.edit(item.id, { status: 'done', note: '', file: { name: item.file.name, size: item.file.size } });
      } catch (error) {
        this.edit(item.id, { status: 'failed', note: error.kind === 'cancelled' ? 'তোলা হয়নি।' : describe(error) });
      }
    }
    this.current = null;
    this.isRunning = false;
    screen?.release();
  }

  async send(item, signal) {
    this.lock ??= await readLock(config.publicKey);
    const cover = await this.sendCover(item, signal);
    const contents = await (this.storage ? this.sendWhole(item, signal) : this.sendPieces(item, signal));
    if (signal.aborted) throw new StoreError('cancelled');

    const { target, title, places, replaces } = item;
    const about = { ...contents, cover, uploaded: new Date().toISOString() };
    const library = await (replaces
      ? this.change(`Put a new version of ${target.id}`, replaceNote(replaces.file, target.file, about))
      : this.change(`Add the note ${target.id}`, addNote(target, { ...about, title, places })));
    if (!hasNote(library, target.file)) throw new StoreError('other', 'নোটটা এর মধ্যে মুছে গেছে');
    if (!this.storage) this.set({ usedBytes: this.now.usedBytes + sealedSize(item.file.size) });
  }

  /** Puts the first page in the repo, sealed like the PDF. Without one, the app shows "PDF" there. */
  async sendCover(item, signal) {
    const picture = await firstPage(item.file);
    if (!picture) return null;
    const parts = [];
    for await (const bytes of seal(picture, this.lock)) parts.push(bytes);
    return this.persist(() => this.store.upload(parts[0], { signal }), signal, this.noteFor(item));
  }

  /** Puts a PDF in the storage as one file. */
  async sendWhole(item, signal) {
    const { storage } = this.storage;
    if ((this.library().catalog.storage ?? storage) !== storage) throw new StoreError('moved');
    await this.storage.makeSure(sealedSize(item.file.size));
    const parts = [];
    for await (const bytes of seal(item.file, this.lock)) parts.push(new Blob([bytes]));
    const onProgress = (part) => this.edit(item.id, { sent: part * sealedSize(item.file.size) });
    const stored = await this.persist(
      () => this.storage.put(parts, storedKeys(this.library()), { signal, onProgress }), signal, this.noteFor(item));
    return { stored, storage };
  }

  /** Puts a PDF in the repo, in pieces. */
  async sendPieces(item, signal) {
    const pieces = [];
    let sent = 0;
    for await (const bytes of seal(item.file, this.lock)) {
      const onProgress = (part) => this.edit(item.id, { sent: sent + part * bytes.length });
      pieces.push(await this.persist(() => this.store.upload(bytes, { signal, onProgress }), signal, this.noteFor(item)));
      sent += bytes.length;
      this.edit(item.id, { sent });
    }
    return { pieces };
  }

  noteFor = ({ id }) => (note) => this.edit(id, { note: note && `${note} নিজে থেকেই আবার চেষ্টা হচ্ছে।` });

  // Notes

  editNote = (file, { title, places }) => this.change('Change a note', editNote(file, { title, in: places }));

  remove = (file) => {
    const before = this.library();
    this.change('Remove a note', removeNote(file));
    this.offerUndo('নোটটা', () => this.change('Put a note back', restoreNote(file, before)));
  };

  /** Removes a folder and all that is in it. [place] begins with the exam. */
  removeFolder = (place, name) => {
    if (this.isUploadingTo(place)) return;
    const before = this.library();
    const [exam, ...ids] = place.split('/');
    const path = ids.join('/');
    this.change(`Remove the folder ${place}`, removeFolder(exam, path));
    this.choose(this.now.exam, this.now.subject);
    this.offerUndo(`“${name}” ফোল্ডারটা`, () =>
      this.change(`Put the folder ${place} back`, restoreFolder(exam, path, before)));
  };

  offerUndo(name, putBack) {
    clearTimeout(this.forget);
    this.set({ removed: { name, putBack } });
    this.forget = setTimeout(() => this.set({ removed: null }), UNDO_TIME);
  }

  undo = () => {
    clearTimeout(this.forget);
    const { putBack } = this.now.removed;
    this.set({ removed: null });
    putBack();
  };

  render(_, state) {
    const library = state.base && this.library();
    return h(Page, { app: this, state, config, library, notes: library ? notesOf(library) : [] });
  }
}

/** Looks whether a file can be uploaded, by more than its name. */
async function inspect(file) {
  const bad = (note) => ({ status: 'bad', note });
  if (file.size > LARGEST_MB * 1024 * 1024) {
    return bad(`${bn(Math.ceil(file.size / 1024 / 1024))} MB, ${bn(LARGEST_MB)} MB-র বেশি। ছোট করে বা ভাগ করে আবার দিন।`);
  }
  try {
    const start = await file.slice(0, 1024).text();
    return start.includes('%PDF-') ? { status: 'ready', note: '' } : bad('এটা PDF নয়, তাই তোলা যাবে না।');
  } catch {
    return bad('ফাইলটা পড়া যাচ্ছে না।');
  }
}

function pause(seconds, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(go, seconds * 1000);
    const stop = () => { end(); reject(new StoreError('cancelled')); };
    function end() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      window.removeEventListener('online', go);
    }
    function go() { end(); resolve(); }
    signal?.addEventListener('abort', stop);
    window.addEventListener('online', go);
  });
}

render(h(App), document.body);
