// What is in the notes repo, and every change the page can make to it.
//
// A library is { catalog, files }: the contents of catalog.json (docs/CATALOG.md), and a Map from the
// path of each file to its { sha, size }. The functions never change a library but return a new one,
// so a change can be made again on a newer library when another tab or phone was faster. For the same
// reason a change to something that is gone does nothing.

import { folderName, titleOf } from './text.js';

export const ICONS = ['book', 'government', 'bank', 'graduation', 'school', 'medical', 'engineering', 'law',
  'shield', 'globe', 'calculator', 'science'];
export const OTHERS = 'Others';

const nfc = (text) => text.normalize('NFC');
const samePath = (a, b) => nfc(a) === nfc(b);
const folderOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** Reads catalog.json. Throws when it has a mistake in it, so that the page does not write over it. */
export function readCatalog(text) {
  const catalog = JSON.parse(text);
  const listOf = (list, field) => Array.isArray(list) && list.every((item) => typeof item?.[field] === 'string');
  const exams = catalog.exams ?? [];
  const notes = catalog.notes ?? [];
  if (!listOf(exams, 'id') || !listOf(notes, 'file') || !exams.every((exam) => listOf(exam.subjects ?? [], 'id'))) {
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
  return [...found].map(([file, size]) => {
    const entry = listed.get(nfc(file));
    return {
      file,
      size,
      isSealed: file.endsWith('.npdf'),
      title: entry?.title ?? titleOf(file.slice(file.lastIndexOf('/') + 1)),
      places: entry?.in?.length ? entry.in : [folderPlace(file)],
      uploaded: entry?.uploaded ?? null,
    };
  }).sort((a, b) => (b.uploaded ?? '').localeCompare(a.uploaded ?? '') || a.title.localeCompare(b.title, 'bn'));
}

function folderPlace(file) {
  const folders = file.split('/').slice(0, -1);
  return folders.length >= 2 ? `${folders[0]}/${folders[1]}` : `${OTHERS}/${folders[0] ?? OTHERS}`;
}

export function placeName(catalog, place) {
  const [examId, subjectId] = place.split('/');
  const exam = catalog.exams.find((e) => e.id === examId);
  const subject = exam?.subjects.find((s) => s.id === subjectId);
  const nameOf = (id) => (id === OTHERS ? 'অন্যান্য' : titleOf(id));
  return `${exam?.name ?? nameOf(examId)} › ${subject?.name ?? nameOf(subjectId)}`;
}

// Exams and subjects

const withExams = (library, exams) => ({ ...library, catalog: { ...library.catalog, exams } });
const changeExam = (library, id, change) =>
  withExams(library, library.catalog.exams.map((exam) => (exam.id === id ? change(exam) : exam)));
const changeSubjects = (library, examId, change) =>
  changeExam(library, examId, (exam) => ({ ...exam, subjects: change(exam.subjects) }));
const add = (list, item) => (list.some((other) => other.id === item.id) ? list : [...list, item]);

function moveUp(list, id) {
  const at = list.findIndex((item) => item.id === id);
  if (at < 1) return list;
  return list.with(at - 1, list[at]).with(at, list[at - 1]);
}

export const newExam = ({ catalog }, name) =>
  ({ id: folderName(name, [OTHERS, ...catalog.exams.map((e) => e.id)]), name, icon: 'book', subjects: [] });
export const newSubject = ({ catalog }, examId, name) =>
  ({ id: folderName(name, catalog.exams.find((e) => e.id === examId).subjects.map((s) => s.id)), name });

export const addExam = (exam) => (library) => withExams(library, add(library.catalog.exams, exam));
export const editExam = (id, change) => (library) => changeExam(library, id, (exam) => ({ ...exam, ...change }));
export const moveExamUp = (id) => (library) => withExams(library, moveUp(library.catalog.exams, id));
export const addSubject = (examId, subject) => (library) =>
  changeSubjects(library, examId, (subjects) => add(subjects, subject));
export const editSubject = (examId, id, change) => (library) =>
  changeSubjects(library, examId, (subjects) => subjects.map((s) => (s.id === id ? { ...s, ...change } : s)));
export const moveSubjectUp = (examId, id) => (library) =>
  changeSubjects(library, examId, (subjects) => moveUp(subjects, id));

export const countIn = (notes, examId, subjectId) => notes.filter((note) =>
  note.places.some((place) => (subjectId ? place === `${examId}/${subjectId}` : place.startsWith(`${examId}/`)))).length;

/** Removes an exam, or one of its subjects, unless there are notes in it. */
export const removePlace = (examId, subjectId) => (library) => {
  if (countIn(notesOf(library), examId, subjectId) > 0) return library;
  if (subjectId) return changeSubjects(library, examId, (subjects) => subjects.filter((s) => s.id !== subjectId));
  return withExams(library, library.catalog.exams.filter((exam) => exam.id !== examId));
};

// Notes

const entryOf = (catalog, file) => catalog.notes.find((note) => samePath(note.file, file));
const pathsOf = (files, file) =>
  [...files.keys()].filter((path) => path === file || path.startsWith(`${file}/`));

/** Changes what the catalog says about a PDF, also when it says nothing yet. */
export const editNote = (file, change) => (library) => {
  const { catalog, files } = library;
  if (!pathsOf(files, file).length) return library;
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

const withPieces = (files, file, pieces) => {
  const next = new Map(files);
  for (const path of pathsOf(files, file)) next.delete(path);
  pieces.forEach((piece, i) => next.set(`${file}/${String(i + 1).padStart(2, '0')}`, piece));
  return next;
};

export const addNote = ({ id, file }, { title, places, pieces, uploaded }) => ({ catalog, files }) => ({
  files: withPieces(files, file, pieces),
  catalog: {
    ...catalog,
    notes: [...catalog.notes.filter((note) => note.id !== id), { id, file, title, in: places, uploaded }],
  },
});

/**
 * Puts a new version of a note in place of the old one. The app must go on seeing the same note, with
 * its star and its reading position, so the id stays; a note without one has its path as id.
 */
export const replaceNote = (oldFile, file, { pieces, uploaded }) => (library) => {
  const { catalog, files } = library;
  const old = notesOf(library).find((note) => note.file === oldFile);
  if (!old && !entryOf(catalog, file)) return library;
  const entry = entryOf(catalog, oldFile) ?? entryOf(catalog, file) ?? { title: old.title, in: old.places };
  const kept = withPieces(files, oldFile, []);
  return {
    files: withPieces(kept, file, pieces),
    catalog: {
      ...catalog,
      notes: [
        ...catalog.notes.filter((note) => note !== entry),
        { ...entry, id: entry.id ?? oldFile, title: entry.title ?? old.title, file, uploaded },
      ],
    },
  };
};

export const removeNote = (file) => ({ catalog, files }) => ({
  files: withPieces(files, file, []),
  catalog: { ...catalog, notes: catalog.notes.filter((note) => !samePath(note.file, file)) },
});

/** Takes back a removal: gives [file] all that [before] had of it. GitHub still has the contents. */
export const restoreNote = (file, before) => ({ catalog, files }) => {
  const entry = entryOf(before.catalog, file);
  const next = new Map(files);
  for (const path of pathsOf(before.files, file)) next.set(path, before.files.get(path));
  const others = catalog.notes.filter((note) => !samePath(note.file, file));
  return { files: next, catalog: { ...catalog, notes: entry ? [...others, entry] : others } };
};
