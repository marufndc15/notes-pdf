// What is in the notes repo, and every change the page can make to it.
//
// A library is { catalog, files }: the contents of catalog.json (docs/CATALOG.md), and a Map from the
// path of each file to its { sha, size }. The functions never change a library but return a new one,
// so a change can be made again on a newer library when another tab or phone was faster. For the same
// reason a change to something that is gone does nothing.

import { digits, folderName, titleOf } from './text.js';

export const ICONS = ['book', 'government', 'bank', 'graduation', 'school', 'medical', 'engineering', 'law',
  'shield', 'globe', 'calculator', 'science'];
export const OTHERS = 'Others';

const nfc = (text) => text.normalize('NFC');
const namesIn = (path) => path.split('/').filter(Boolean);
const samePath = (a, b) => nfc(a) === nfc(b);
const folderOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** Reads catalog.json. Throws when it has a mistake in it, so that the page does not write over it. */
export function readCatalog(text) {
  const catalog = JSON.parse(text);
  const listOf = (list, field) => Array.isArray(list) && list.every((item) => typeof item?.[field] === 'string');
  const exams = catalog.exams ?? [];
  const notes = catalog.notes ?? [];
  const areFolders = (list) => listOf(list, 'id') && list.every((folder) => areFolders(folder.folders ?? []));
  if (!listOf(exams, 'id') || !listOf(notes, 'file') || !exams.every((exam) => areFolders(exam.subjects ?? []))) {
    throw new SyntaxError('This is not a list of exams');
  }
  return { ...catalog, exams: exams.map((exam) => ({ ...exam, subjects: exam.subjects ?? [] })), notes };
}

export const writeCatalog = (catalog) => `${JSON.stringify({ version: 1, ...catalog }, null, 2)}\n`;

// Looking

/** The PDFs in the repo with what the catalog says about them, the newest first. */
export function notesOf({ catalog, files }) {
  const listed = new Map(catalog.notes.map((note) => [nfc(note.file), note]));
  const found = new Map();
  for (const [path, { size }] of files) {
    const folder = folderOf(path);
    const file = folder.endsWith('.npdf') ? folder : path;
    if (!/\.n?pdf$/i.test(file)) continue;
    found.set(file, (found.get(file) ?? 0) + size);
  }
  for (const { file, stored } of catalog.notes) if (stored) found.set(file, stored.size);
  return [...found].map(([file, size]) => {
    const entry = listed.get(nfc(file));
    return {
      file,
      size,
      isSealed: file.endsWith('.npdf'),
      title: entry?.title ?? titleOf(file.slice(file.lastIndexOf('/') + 1)),
      places: entry?.in?.length ? entry.in : [folderPlace(catalog, file)],
      uploaded: entry?.uploaded ?? null,
    };
  }).sort((a, b) => (b.uploaded ?? '').localeCompare(a.uploaded ?? '') || a.title.localeCompare(b.title, 'bn'));
}

/** The folder a file lies in: the innermost one in the catalog, or else the subject. The app does the same. */
function folderPlace(catalog, file) {
  const [exam, ...folders] = file.split('/').slice(0, -1);
  if (!folders.length) return `${OTHERS}/${exam ?? OTHERS}`;
  const known = pathTo(catalog, exam, folders.join('/')).map((folder) => folder.id);
  return [exam, ...(known.length ? known : folders.slice(0, 1))].join('/');
}

export function placeName(catalog, place) {
  const [examId, ...ids] = namesIn(place);
  const known = pathTo(catalog, examId, ids.join('/'));
  const nameOf = (id) => (id === OTHERS ? 'অন্যান্য' : titleOf(id));
  const exam = catalog.exams.find((e) => e.id === examId);
  return [exam?.name ?? nameOf(examId), ...ids.map((id, i) => known[i]?.name ?? nameOf(id))].join(' › ');
}

// Exams and their folders. A folder is known by its path inside the exam, such as "Bangla/Class-9".

/** The folders of an exam, or those inside one of its folders. */
export const foldersIn = (catalog, examId, path = '') => namesIn(path).reduce(
  (list, id) => list.find((folder) => folder.id === id)?.folders ?? [],
  catalog.exams.find((exam) => exam.id === examId)?.subjects ?? [],
);

/** The folders on the way to a path, for as far as they are in the catalog. */
export function pathTo(catalog, examId, path) {
  const found = [];
  let list = foldersIn(catalog, examId);
  for (const id of namesIn(path)) {
    const folder = list.find((f) => f.id === id);
    if (!folder) break;
    found.push(folder);
    list = folder.folders ?? [];
  }
  return found;
}

export const outerOf = folderOf;
const lastOf = (path) => path.slice(path.lastIndexOf('/') + 1);

const withExams = (library, exams) => ({ ...library, catalog: { ...library.catalog, exams } });
const changeExam = (library, id, change) =>
  withExams(library, library.catalog.exams.map((exam) => (exam.id === id ? change(exam) : exam)));
const changeFolders = (library, examId, path, change) => {
  const within = (list, [id, ...rest]) => (id === undefined ? change(list)
    : list.map((folder) => (folder.id === id ? { ...folder, folders: within(folder.folders ?? [], rest) } : folder)));
  return changeExam(library, examId, (exam) => ({ ...exam, subjects: within(exam.subjects, namesIn(path)) }));
};
const add = (list, item) => (list.some((other) => other.id === item.id) ? list : [...list, item]);

function moveUp(list, id) {
  const at = list.findIndex((item) => item.id === id);
  if (at < 1) return list;
  return list.with(at - 1, list[at]).with(at, list[at - 1]);
}

export const newExam = ({ catalog }, name) =>
  ({ id: folderName(name, [OTHERS, NEWS, ...catalog.exams.map((e) => e.id)]), name, icon: 'book', subjects: [] });
export const newFolder = ({ catalog }, examId, outer, name) =>
  ({ id: folderName(name, foldersIn(catalog, examId, outer).map((folder) => folder.id)), name });

export const addExam = (exam) => (library) => withExams(library, add(library.catalog.exams, exam));
export const editExam = (id, change) => (library) => changeExam(library, id, (exam) => ({ ...exam, ...change }));

/** What the app does not show: exams, and folders as "Exam/Folder". The newspapers are the exam 'News'. */
export const NEWS = 'News';
export const isHidden = (catalog, place) => (catalog.hidden ?? []).includes(place);
const withHidden = (library, hidden) => {
  const { hidden: _, ...catalog } = library.catalog;
  return { ...library, catalog: hidden.length ? { ...catalog, hidden } : catalog };
};
export const show = (place, isShown) => (library) => {
  const others = (library.catalog.hidden ?? []).filter((other) => other !== place);
  return withHidden(library, isShown ? others : [...others, place]);
};
/** A later folder can get the same id, and must not be hidden from the start. */
const forgetHidden = (library, place) =>
  withHidden(library, (library.catalog.hidden ?? []).filter((other) => !isWithin(other, place)));

export const moveExamUp = (id) => (library) => withExams(library, moveUp(library.catalog.exams, id));
export const addFolder = (examId, outer, folder) => (library) =>
  changeFolders(library, examId, outer, (folders) => add(folders, folder));
export const editFolder = (examId, path, change) => (library) => changeFolders(library, examId, outerOf(path), (folders) =>
  folders.map((folder) => (folder.id === lastOf(path) ? { ...folder, ...change } : folder)));
export const moveFolderUp = (examId, path) => (library) =>
  changeFolders(library, examId, outerOf(path), (folders) => moveUp(folders, lastOf(path)));

/** Whether a place is the exam or folder [outer], or somewhere inside it. */
export const isWithin = (place, outer) => place === outer || place.startsWith(`${outer}/`);

/** How many notes are in an exam, or in one of its folders and all that is inside it. */
export const countIn = (notes, examId, path) => {
  const outer = path ? `${examId}/${path}` : examId;
  return notes.filter((note) => note.places.some((place) => isWithin(place, outer))).length;
};

/** "৯-১০" for "ক্লাস ৯-১০", or nothing when this is not a class. The app does the same. */
export const classNumber = (name) =>
  name.trim().match(/^(?:ক্লাস|শ্রেণি|class)\s*(\p{Nd}+(?:\s*[-–]\s*\p{Nd}+)?)$/iu)?.[1];
const classOf = (name) => parseInt(digits(classNumber(name) ?? ''), 10);

/** Whether there are classes among the folders, so that there is an order to choose. */
export const areClasses = (folders) => folders.filter(({ name }) => classNumber(name)).length > 1;

/** Puts classes in order, with the other folders after them, the way the app does. */
export function sortClasses(folders, highestFirst) {
  if (!areClasses(folders)) return folders;
  const classes = folders.filter(({ name }) => classNumber(name)).sort((a, b) => classOf(a.name) - classOf(b.name));
  return [...(highestFirst ? classes.reverse() : classes), ...folders.filter(({ name }) => !classNumber(name))];
}

/**
 * What the app shows at a place: the folders there, empty ones too, and the notes right there. The
 * place '' has the exams. A folder that is not in the catalog comes last, so that every note can be found.
 */
export function browse(catalog, notes, at) {
  const start = at ? `${at}/` : '';
  const [examId, ...ids] = namesIn(at);
  const known = at ? foldersIn(catalog, examId, ids.join('/')) : catalog.exams;
  const used = notes.flatMap(({ places }) => places).filter((place) => place.startsWith(start))
    .map((place) => place.slice(start.length).split('/')[0]);
  const all = new Set([...known.map(({ id }) => id), ...used]);
  return {
    folders: [...all].map((id) => {
      const place = start + id;
      const folder = known.find((f) => f.id === id);
      return {
        place,
        name: placeName(catalog, place).split(' › ').at(-1),
        icon: folder?.icon,
        isKnown: !!folder,
        folders: (folder?.subjects ?? folder?.folders ?? []).length,
        notes: notes.filter(({ places }) => places.some((p) => isWithin(p, place))).length,
      };
    }),
    notes: notes.filter(({ places }) => places.includes(at)),
  };
}

/** Removes an exam, or one of its folders, unless there are notes in it. */
export const removePlace = (examId, path) => (library) => {
  if (countIn(notesOf(library), examId, path) > 0) return library;
  if (path) {
    return changeFolders(forgetHidden(library, `${examId}/${path}`), examId, outerOf(path), (folders) => folders.filter((f) => f.id !== lastOf(path)));
  }
  return withExams(forgetHidden(library, examId), library.catalog.exams.filter((exam) => exam.id !== examId));
};

// Notes

const entryOf = (catalog, file) => catalog.notes.find((note) => samePath(note.file, file));
const pathsOf = (files, file) =>
  [...files.keys()].filter((path) => path === file || path.startsWith(`${file}/`));

/** Whether the contents of a PDF are there, in the repo or in the storage. */
export const hasNote = ({ catalog, files }, file) =>
  pathsOf(files, file).length > 0 || !!entryOf(catalog, file)?.stored;

/** The files in the storage that belong to a note. */
export const storedKeys = ({ catalog }) => catalog.notes.flatMap((note) => note.stored?.key ?? []);

/** The notes that are only in a folder, so that they go when it goes. */
export const onlyIn = (notes, place) => notes.filter((note) => note.places.every((p) => isWithin(p, place)));

/** Removes a folder with all that is in it. A note that is in another folder too stays there. */
export const removeFolder = (examId, path) => (library) => {
  const outer = `${examId}/${path}`;
  const notes = notesOf(library);
  const gone = new Set(onlyIn(notes, outer).map(({ file }) => file));
  let next = library;
  for (const { file, places } of notes) {
    if (gone.has(file)) next = removeNote(file)(next);
    else if (places.some((p) => isWithin(p, outer))) next = editNote(file, { in: places.filter((p) => !isWithin(p, outer)) })(next);
  }
  return changeFolders(forgetHidden(next, outer), examId, outerOf(path), (folders) => folders.filter((f) => f.id !== lastOf(path)));
};

/** Takes back the removal of a folder: gives it all that [before] had in it. */
export const restoreFolder = (examId, path, before) => (library) => {
  const beside = foldersIn(before.catalog, examId, outerOf(path));
  const at = beside.findIndex((folder) => folder.id === lastOf(path));
  const outer = `${examId}/${path}`;
  const hidden = (before.catalog.hidden ?? []).filter((place) => isWithin(place, outer));
  const shown = hidden.reduce((next, place) => show(place, false)(next), library);
  const back = changeFolders(shown, examId, outerOf(path), (folders) =>
    (at < 0 || folders.some((f) => f.id === lastOf(path)) ? folders : folders.toSpliced(at, 0, beside[at])));
  return notesOf(before).filter(({ places }) => places.some((p) => isWithin(p, outer)))
    .reduce((next, { file }) => restoreNote(file, before)(next), back);
};

/** Gives a note its cover, unless it has one by now or is gone. */
export const addCover = (file, cover) => (library) => {
  const entry = entryOf(library.catalog, file);
  if (!entry || entry.cover) return library;
  const path = coverPath(entry.file);
  const next = editNote(file, { cover: path })(library);
  return { ...next, files: withCover(next.files, null, path, cover) };
};

/** Changes what the catalog says about a PDF, also when it says nothing yet. */
export const editNote = (file, change) => (library) => {
  const { catalog } = library;
  if (!hasNote(library, file)) return library;
  const entry = entryOf(catalog, file);
  const notes = entry
    ? catalog.notes.map((note) => (note === entry ? { ...note, ...change } : note))
    : [...catalog.notes, { file, ...change }];
  return { ...library, catalog: { ...catalog, notes } };
};

/** Where a new PDF goes. The name says nothing, so a note can get another title and keep its file. */
export function newFile(place) {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const id = Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => letters[n % letters.length]).join('');
  return { id: `n-${id}`, file: `${place}/n-${id}.npdf` };
}

const withStorage = (catalog, storage) => (storage ? { ...catalog, storage } : catalog);

const withPieces = (files, file, pieces = []) => {
  const next = new Map(files);
  for (const path of pathsOf(files, file)) next.delete(path);
  pieces.forEach((piece, i) => next.set(`${file}/${String(i + 1).padStart(2, '0')}`, piece));
  return next;
};

/** Takes the cover away that belongs to an entry of the catalog, and puts [cover] at [path] if there is one. */
const withCover = (files, entry, path, cover) => {
  const next = new Map(files);
  if (entry?.cover) next.delete(entry.cover);
  if (cover) next.set(path, cover);
  return next;
};
const coverPath = (file) => `covers/${file.slice(file.lastIndexOf('/') + 1).replace(/\.npdf$/, '')}.cover`;

/**
 * The contents of a note are either [pieces], which are files in the repo, or [stored], which is one
 * file in the storage: { key, size, sha256 }. Then [storage] is the address that the key belongs to.
 * [cover] is a file in the repo with the first page, or null.
 */
export const addNote = ({ id, file }, { title, places, pieces, stored, storage, uploaded, cover }) => ({ catalog, files }) => ({
  files: withCover(withPieces(files, file, pieces), null, coverPath(file), cover),
  catalog: {
    ...withStorage(catalog, storage),
    notes: [...catalog.notes.filter((note) => note.id !== id), {
      id, file, title, in: places, uploaded, ...(stored && { stored }), ...(cover && { cover: coverPath(file) }),
    }],
  },
});

/**
 * Puts a new version of a note in place of the old one. The app must go on seeing the same note, with
 * its star and its reading position, so the id stays; a note without one has its path as id.
 */
export const replaceNote = (oldFile, file, { pieces, stored, storage, uploaded, cover }) => (library) => {
  const { catalog, files } = library;
  const old = notesOf(library).find((note) => note.file === oldFile);
  if (!old && !entryOf(catalog, file)) return library;
  const before = entryOf(catalog, oldFile) ?? entryOf(catalog, file) ?? { title: old.title, in: old.places };
  const { stored: _, cover: __, ...entry } = before;
  const kept = withCover(withPieces(files, oldFile), before, coverPath(file), cover);
  return {
    files: withPieces(kept, file, pieces),
    catalog: {
      ...withStorage(catalog, storage),
      notes: [
        ...catalog.notes.filter((note) => note.file !== entry.file),
        { ...entry, id: entry.id ?? oldFile, title: entry.title ?? old.title, file, uploaded, ...(stored && { stored }), ...(cover && { cover: coverPath(file) }) },
      ],
    },
  };
};

export const removeNote = (file) => ({ catalog, files }) => ({
  files: withCover(withPieces(files, file), entryOf(catalog, file)),
  catalog: { ...catalog, notes: catalog.notes.filter((note) => !samePath(note.file, file)) },
});

/** Takes back a removal: gives [file] all that [before] had of it. GitHub still has the contents. */
export const restoreNote = (file, before) => ({ catalog, files }) => {
  const entry = entryOf(before.catalog, file);
  const next = new Map(files);
  for (const path of pathsOf(before.files, file)) next.set(path, before.files.get(path));
  if (before.files.has(entry?.cover)) next.set(entry.cover, before.files.get(entry.cover));
  const others = catalog.notes.filter((note) => !samePath(note.file, file));
  return { files: next, catalog: { ...catalog, notes: entry ? [...others, entry] : others } };
};
