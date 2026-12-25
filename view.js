// How the page looks. Everything it does is in app.js.

import { Component, h } from './vendor/preact.js';
import htm from './vendor/htm.js';
import {
  areClasses, browse, classNumber, countIn, foldersIn, ICONS, isHidden, NEWS, onlyIn, outerOf, pathTo, placeName, sortClasses,
} from './library.js';
import { isBig } from './releases.js';
import { sealedSize } from './seal.js';
import { bn, day, firstLetter, gigabytes, matches, size } from './text.js';

const html = htm.bind(h);
const GB = 1024 ** 3;
const ROOM = 5 * GB;
const CROWDED = 4 * GB;
const SHOWN = 30;
const COLORS = ['#7A1B38', '#8C4A2F', '#54406E', '#2F5D62', '#6E5A1E'];

const PATHS = {
  tick: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M6 6l12 12M18 6 6 18',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  back: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  sort: 'M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  again: 'M20 11a8 8 0 0 0-14.5-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 4L20 15M20 20v-5h-5',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  // The pictures of exams, the same as in the app's ExamIcon.kt.
  book: 'M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.5 5-2 9-2v-14c-4 0-7 .5-9 2zM12 6.5v14',
  government: 'M3 9l9-5 9 5zM5 9v8M9.5 9v8M14.5 9v8M19 9v8M3 17h18M2 20h20',
  bank: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6 10v.01M18 14v.01M5 20h14',
  graduation: 'M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6',
  school: 'M3 4h18v12H3zM12 16v2M8 21l4-3 4 3M7 8h7M7 12h4',
  medical: 'M3 8h18v12H3zM9 8V5h6v3M12 11v6M9 14h6',
  engineering: 'M12 2.5v2M10 6.5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M11.2 8.3L6 20M12.8 8.3L18 20M7.5 15c3 1.5 6 1.5 9 0',
  law: 'M12 4v16M8 20h8M5 7h14M5 7l-3 7a3.2 3.2 0 0 0 6 0zM19 7l-3 7a3.2 3.2 0 0 0 6 0z',
  shield: 'M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-4.5',
  globe: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c4 5 4 13 0 18M12 3c-4 5-4 13 0 18',
  calculator: 'M6 3h12v18H6zM9 7h6M9 12v.01M12 12v.01M15 12v.01M9 16.5v.01M12 16.5v.01M15 16.5v.01',
  science: 'M9 3h6M10 3v6L4.8 18.3A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.7L14 9V3M7.5 15h9',
};
const ICON_NAMES = {
  book: 'বই', government: 'সরকারি ভবন', bank: 'টাকা', graduation: 'টুপি', school: 'ক্লাস', medical: 'চিকিৎসা',
  engineering: 'কম্পাস', law: 'আইন', shield: 'ঢাল', globe: 'পৃথিবী', calculator: 'ক্যালকুলেটর', science: 'বিজ্ঞান',
};

const Icon = ({ name, width = 2, box = 20, ...rest }) => html`
  <svg aria-hidden="true" width=${box} height=${box} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width=${width} stroke-linecap="round" stroke-linejoin="round" ...${rest}><path d=${PATHS[name]} /></svg>`;

const Round = ({ icon, label, look = '', ...rest }) => html`
  <button type="button" class="round ${look}" aria-label=${label} title=${label} ...${rest}><${Icon} name=${icon} /></button>`;

const inside = (outer, id) => (outer ? `${outer}/${id}` : id);
const nameOfLast = (catalog, place) => placeName(catalog, place).split(' › ').at(-1);
const focus = (element) => element?.focus();
const letterColor = (index) => ({ background: COLORS[Math.max(0, index) % COLORS.length] });

/** Tells [save] the new text when somebody is done typing. Without any text, the old one comes back. */
const commit = (old, save) => (event) => {
  const text = event.target.value.trim().normalize('NFC');
  if (text && text !== old) save(text);
  else event.target.value = old;
};
const leaveOnEnter = (event) => event.key === 'Enter' && event.target.blur();

export function Page({ app, state, config, library, notes }) {
  const { stage, problem } = state;
  return html`
    <${Header} state=${state} app=${app} notes=${notes} config=${config} />
    <main>
      ${stage === 'setup' && html`<${Setup} connect=${app.connect} problem=${problem} config=${config} />`}
      ${stage === 'loading' && html`<section class="card setup" role="status"><p>GitHub থেকে তালিকা আনা হচ্ছে…</p></section>`}
      ${stage === 'failed' && html`
        <section class="card setup stack" role="alert">
          <p>${problem}</p>
          <div class="wrap">
            <button type="button" class="pill main" onClick=${app.tryAgain}>আবার চেষ্টা করুন</button>
            <button type="button" class="pill" onClick=${app.changeToken}>Token বদলান</button>
          </div>
        </section>`}
      ${stage === 'ready' && html`
        ${state.saveProblem && html`
          <div class="card bars message between in" role="alert">
            <span class="grow">সেভ হয়নি। ${state.saveProblem}</span>
            <div class="wrap">
              <button type="button" class="pill warn" onClick=${app.save}>আবার চেষ্টা</button>
              <button type="button" class="pill warn" onClick=${app.changeToken}>Token বদলান</button>
              <button type="button" class="pill warn" onClick=${app.dropChanges}>বাদ দিন</button>
            </div>
          </div>`}
        <${Upload} app=${app} state=${state} catalog=${library.catalog} notes=${notes} />
        <${Notes} app=${app} catalog=${library.catalog} notes=${notes} removed=${state.removed} />`}
    </main>`;
}

function Header({ state, app, notes, config }) {
  const { stage, usedBytes, queue, pending, saveProblem } = state;
  const waiting = queue.filter((item) => ['ready', 'up'].includes(item.status))
    .reduce((sum, item) => sum + sealedSize(item.file.size), 0);
  const note = waiting ? `তালিকার নোট উঠলে আরও ${size(waiting)} লাগবে`
    : usedBytes >= CROWDED ? 'জায়গা প্রায় শেষ, এবার বড় জায়গায় যেতে হবে' : '৪ GB হলে সতর্ক করা হবে';
  const percent = (bytes) => ({ width: `${Math.min(100, (bytes / ROOM) * 100)}%` });
  return html`
    <header><div>
      <div class="intro">
        <h1>নোট তুলুন</h1>
        <p>এখানে তুললেই অ্যাপে চলে আসবে।</p>
        ${stage === 'ready' && html`<p class="small" role="status">
          ${saveProblem ? 'সেভ আটকে আছে' : pending.length ? 'সেভ হচ্ছে…' : 'সব সেভ হয়ে আছে'}
        </p>`}
      </div>
      ${stage === 'ready' && config.relay && html`
        <div class="meter">
          <div class="between"><span>মোট নোট</span><strong>${gigabytes(notes.reduce((sum, n) => sum + n.size, 0))} GB</strong></div>
          <p class="small">${waiting ? note : 'মোট জায়গার সীমা নেই'}</p>
        </div>`}
      ${stage === 'ready' && !config.relay && html`
        <div class="meter">
          <div class="between"><span>মোট জায়গা</span><strong>৫ GB-র মধ্যে ${gigabytes(usedBytes)} GB</strong></div>
          <div class="bar"><i style=${percent(usedBytes)} /><i style=${percent(waiting)} /></div>
          <p class="small">${note}</p>
        </div>`}
    </div></header>`;
}

function Setup({ connect, problem, config }) {
  const link = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
    name: 'Notes upload page', description: 'Uploads notes from the upload page', target_name: config.owner,
    expires_in: 365, contents: 'write',
  })}`;
  const submit = (event) => {
    event.preventDefault();
    const token = event.target.elements.token.value.trim();
    if (token) connect(token);
  };
  return html`
    <section class="card setup stack in">
      <h2>একবারের কাজ: GitHub token</h2>
      <p class="soft">Token হলো চাবির মতো। এটা থাকলে শুধু আপনিই এই page থেকে নোট তুলতে পারবেন।</p>
      ${problem && html`<p class="message" role="alert">${problem}</p>`}
      <ol>
        <li><a class="pill" href=${link} target="_blank" rel="noopener noreferrer">GitHub-এ token-এর page খুলুন</a></li>
        <li><strong>Repository access</strong>-এ <strong>Only select repositories</strong> বেছে
          <strong> ${config.repo}</strong> দিন। বাকিটা আগে থেকেই ঠিক করা।</li>
        <li>নিচে <strong>Generate token</strong> চাপুন, তারপর token-টা copy করে এখানে বসান।</li>
      </ol>
      <form class="stack" onSubmit=${submit}>
        <input class="field" name="token" type="password" autocomplete="off" spellcheck="false" aria-label="GitHub token"
          placeholder="github_pat_…" />
        <button type="submit" class="pill main big">শুরু করুন</button>
      </form>
      <p class="small soft">Token শুধু এই browser-এ থাকে, আর শুধু GitHub-এ যায়। কাউকে দেখাবেন না।</p>
    </section>`;
}

/** Asks for the name of something new. */
const NewName = ({ label, hint, add, close }) => html`
  <form class="row in" style="flex: 1 1 100%" onSubmit=${(event) => {
    event.preventDefault();
    const name = event.target.elements.name.value.trim().normalize('NFC');
    close();
    if (name) add(name);
  }}>
    <input ref=${focus} class="field new" name="name" aria-label=${label} placeholder=${hint} autocomplete="off"
      onKeyDown=${(event) => event.key === 'Escape' && close()} />
    <button type="submit" class="pill main big">যোগ</button>
  </form>`;

/** Turns an exam or a folder on or off in the app. */
const OnOff = ({ app, catalog, place, name }) => {
  const isOn = !isHidden(catalog, place);
  return html`<button type="button" role="switch" class="switch" aria-checked=${isOn} aria-label="${name}: অ্যাপে দেখাবে"
    title=${isOn ? 'অন: অ্যাপে দেখাচ্ছে' : 'অফ: অ্যাপে দেখাচ্ছে না'} onClick=${() => app.show(place, !isOn)}><i></i></button>`;
};

class Upload extends Component {
  // adding: 'exam', or 'in ' and the path of the folder that gets a new one
  state = { sorting: false, adding: '', sharing: false, isOver: false, icons: '' };

  render({ app, state, catalog, notes }, { sorting, adding, sharing }) {
    const exam = catalog.exams.find((e) => e.id === state.exam);
    const close = () => this.setState({ adding: '' });
    return html`
      <section class="card upload">
        <div class="between">
          <h2>কোন পরীক্ষা?</h2>
          <button type="button" class="pill" aria-pressed=${sorting}
            onClick=${() => this.setState({ sorting: !sorting, adding: '', icons: '', outer: null })}>${sorting ? 'হয়ে গেছে' : 'সাজান, অন-অফ'}</button>
        </div>
        ${sorting ? this.sorter(app, state, catalog, exam, notes) : html`
          <div class="wrap">
            ${catalog.exams.map((e) => html`
              <button type="button" key=${e.id} class="pill big ${e === exam ? 'on' : ''}" aria-pressed=${e === exam}
                onClick=${() => app.choose(e.id)}>${e.name}</button>`)}
            ${adding === 'exam'
              ? html`<${NewName} label="নতুন পরীক্ষার নাম" hint="যেমন প্রাইমারি শিক্ষক" add=${app.addExam} close=${close} />`
              : html`<button type="button" class="pill big dashed" onClick=${() => this.setState({ adding: 'exam' })}>+ নতুন পরীক্ষা</button>`}
          </div>
          ${exam && html`
            ${this.folders(app, state, catalog, notes)}`}`}
        ${!sorting && state.subject && this.share(app, state, catalog, sharing)}
        ${this.zone(app, pathTo(catalog, state.exam, state.subject).at(-1))}
        ${state.queue.length > 0 && html`<div class="queue stack">
          ${state.queue.map((item) => html`<${Item} key=${item.id} item=${item} app=${app} catalog=${catalog} />`)}
        </div>`}
        <${Go} app=${app} state=${state} catalog=${catalog} />
      </section>`;
  }

  /** The folders of the exam, and under them those inside the chosen one, and so on. */
  folders(app, { exam: examId, subject }, catalog, notes) {
    const { adding } = this.state;
    const chosen = pathTo(catalog, examId, subject);
    const levels = [{ outer: '', name: catalog.exams.find((e) => e.id === examId).name, list: foldersIn(catalog, examId) }];
    for (const folder of chosen) {
      if (folder.folders?.length) levels.push({ outer: inside(levels.at(-1).outer, folder.id), name: folder.name, list: folder.folders });
      else break;
    }
    const adder = (outer) => html`<${NewName} label="নতুন ফোল্ডারের নাম" hint="যেমন কম্পিউটার"
      add=${(name) => app.addFolder(outer, name)} close=${() => this.setState({ adding: '' })} />`;
    const add = (outer) => () => this.setState({ adding: `in ${outer}` });
    const isLeaf = chosen.length > 0 && !chosen.at(-1).folders?.length;
    return html`
      ${levels.map(({ outer, name, list }, depth) => {
        const isPassed = depth < levels.length - 1;
        return html`
          <h2 key=${`title ${examId}/${outer}`}>${name}-এর কোন ফোল্ডার?</h2>
          <div key=${`${examId}/${outer}`} class=${isPassed ? 'wrap' : 'subjects'}>
            ${list.map((folder, i) => {
              const path = inside(outer, folder.id);
              const isOn = folder === chosen[depth];
              const go = () => app.choose(examId, path);
              if (isPassed) {
                return html`<button type="button" key=${path} class="pill big ${isOn ? 'on' : ''}" aria-pressed=${isOn} onClick=${go}>${folder.name}</button>`;
              }
              const count = folder.folders?.length;
              return html`
                <button type="button" key=${path} class="subject ${isOn ? 'on' : ''}" aria-pressed=${isOn} onClick=${go}>
                  <span class="letter" aria-hidden="true" style=${letterColor(i)}>${firstLetter(folder.name)}</span>
                  <span><strong>${folder.name}</strong><span class="small">${count ? `${bn(count)}টা ফোল্ডার · ` : ''}${bn(countIn(notes, examId, path))}টা নোট</span></span>
                  ${isOn && html`<span class="tick pop"><${Icon} name="tick" width="3" box="16" /></span>`}
                </button>`;
            })}
            ${adding === `in ${outer}` ? adder(outer)
              : html`<button type="button" class=${isPassed ? 'pill big dashed' : 'subject dashed'} onClick=${add(outer)}>+ নতুন ফোল্ডার</button>`}
          </div>`;
      })}
      ${isLeaf && html`<div key="inside" class="wrap deeper">${adding === `in ${subject}` ? adder(subject)
        : html`<button type="button" class="pill big dashed" onClick=${add(subject)}>+ ${chosen.at(-1).name}-এর ভিতরে ফোল্ডার</button>`}</div>`}`;
  }

  sorter(app, state, catalog, exam, notes) {
    const { icons } = this.state;
    // The folders inside the chosen one, or those beside it when it has none.
    const chosen = pathTo(catalog, state.exam, state.subject);
    const outer = this.state.outer ?? (chosen.at(-1)?.folders?.length ? state.subject : outerOf(state.subject));
    const open = (path) => this.setState({ outer: path });
    return html`
      <div class="stack in">
        <p class="soft">অ্যাপের home-এ এই ক্রমেই দেখাবে। নাম আর ছবিও এখানে বদলানো যাবে। খালি হলে মোছাও যাবে। সুইচ অফ করলে অ্যাপে কেউ দেখবে না, কিন্তু ভেতরের কিছু মুছবে না।</p>
        ${catalog.exams.map((e, i) => html`
          <div key=${e.id} class="sorted ${e === exam ? 'on' : ''}" onFocusIn=${() => { if (e !== exam) { app.choose(e.id); open(''); } }}>
            <div class="row">
              <${Round} icon=${ICONS.includes(e.icon) ? e.icon : 'book'} label="${e.name}: ছবি বদলান" look="filled"
                aria-expanded=${icons === e.id} onClick=${() => this.setState({ icons: icons === e.id ? '' : e.id })} />
              <input key=${e.name} class="field" aria-label="পরীক্ষার নাম" defaultValue=${e.name} onKeyDown=${leaveOnEnter}
                onChange=${commit(e.name, (name) => app.editExam(e.id, { name }))} />
              <${OnOff} app=${app} catalog=${catalog} place=${e.id} name=${e.name} />
              <${Round} icon="up" label="${e.name}: ওপরে নিন" disabled=${i === 0} onClick=${() => app.moveExamUp(e.id)} />
              ${app.isEmpty(notes, e.id) && html`
                <${Round} icon="bin" look="danger" label="${e.name}: মুছুন" onClick=${() => app.removePlace(e.id)} />`}
            </div>
            ${icons === e.id && html`
              <div class="icons in">${ICONS.map((name) => html`
                <button type="button" key=${name} class=${name === e.icon ? 'on' : ''} aria-label=${ICON_NAMES[name]}
                  title=${ICON_NAMES[name]} aria-pressed=${name === e.icon}
                  onClick=${() => { app.editExam(e.id, { icon: name }); this.setState({ icons: '' }); }}><${Icon} name=${name} box="24" /></button>`)}
              </div>`}
          </div>`)}
        <div class="row sorted"><strong class="grow">খবরের কাগজ</strong>
          <${OnOff} app=${app} catalog=${catalog} place=${NEWS} name="খবরের কাগজ" /></div>
        ${exam && html`
          <div class="row">
            ${outer && html`<${Round} icon="back" label="এক ধাপ পিছনে" onClick=${() => open(outerOf(outer))} />`}
            <h2 class="grow">${placeName(catalog, inside(exam.id, outer))}-এর ফোল্ডার</h2>
          </div>
          ${foldersIn(catalog, exam.id, outer).map((folder, i) => {
            const { name } = folder;
            const path = inside(outer, folder.id);
            return html`
              <div key=${`${exam.id}/${path}`} class="row">
                <input key=${name} class="field" aria-label="ফোল্ডারের নাম" defaultValue=${name} onKeyDown=${leaveOnEnter}
                  onChange=${commit(name, (text) => app.editFolder(exam.id, path, { name: text }))} />
                <${OnOff} app=${app} catalog=${catalog} place=${`${exam.id}/${path}`} name=${name} />
                <${Round} icon="up" label="${name}: ওপরে নিন" disabled=${i === 0} onClick=${() => app.moveFolderUp(exam.id, path)} />
                ${app.isEmpty(notes, exam.id, path) && !folder.folders?.length && html`
                  <${Round} icon="bin" look="danger" label="${name}: মুছুন" onClick=${() => app.removePlace(exam.id, path)} />`}
                ${folder.folders?.length > 0 && html`
                  <${Round} icon="next" label="${name}: ভিতরের ফোল্ডার" onClick=${() => open(path)} />`}
              </div>`;
          })}`}
      </div>`;
  }

  share(app, { exam, subject, also }, catalog, sharing) {
    return html`
      <button type="button" class="share between" aria-expanded=${sharing} onClick=${() => this.setState({ sharing: !sharing })}>
        <span>${also.length
          ? `আরও ${bn(also.length)} জায়গায় দেখাবে: ${also.map((place) => placeName(catalog, place)).join(', ')}`
          : 'অন্য জায়গাতেও দেখাবেন?'}</span>
        <${Icon} name="down" />
      </button>
      ${sharing && html`<${Places} catalog=${catalog} without=${`${exam}/${subject}`} chosen=${also} toggle=${app.toggleAlso} />`}`;
  }

  zone(app, subject) {
    const { isOver } = this.state;
    const over = (is) => (event) => { event.preventDefault(); if (isOver !== is) this.setState({ isOver: is }); };
    return html`
      <label class="zone ${isOver ? 'open' : ''}" onDragOver=${over(true)} onDragLeave=${over(false)}
        onDrop=${(event) => { over(false)(event); app.addFiles(event.dataTransfer.files); }}>
        <input type="file" multiple accept="application/pdf,.pdf" aria-label="PDF বাছুন"
          onChange=${(event) => { app.addFiles([...event.target.files]); event.target.value = ''; }} />
        <svg aria-hidden="true" width="170" height="132" viewBox="0 0 170 132">
          <path d="M20 44a10 10 0 0 1 10-10h34l12 12h64a10 10 0 0 1 10 10v58a10 10 0 0 1-10 10H30a10 10 0 0 1-10-10z" fill="#B84A67" />
          <g class="paper p1"><rect x="36" y="38" width="44" height="62" rx="5" fill="#F3CDD4" /><path d="M44 52h28M44 61h28M44 70h18" stroke="#C98A99" stroke-width="3" stroke-linecap="round" /></g>
          <g class="paper p3"><rect x="90" y="38" width="44" height="62" rx="5" fill="#F3CDD4" /><path d="M98 52h28M98 61h28M98 70h18" stroke="#C98A99" stroke-width="3" stroke-linecap="round" /></g>
          <g class="paper p2"><rect x="61" y="32" width="48" height="68" rx="5" fill="#FFFFFF" /><rect x="69" y="42" width="22" height="11" rx="3" fill="#9C2F50" /><path d="M69 62h32M69 71h32" stroke="#E0C6CC" stroke-width="3" stroke-linecap="round" /></g>
          <path d="M14 76a9 9 0 0 1 9-9h124a9 9 0 0 1 9 10l-5 41a10 10 0 0 1-10 9H29a10 10 0 0 1-10-9z" fill="#D9738C" />
          <path d="M23 67h124a9 9 0 0 1 9 9H14a9 9 0 0 1 9-9z" fill="#E898AA" />
          <text x="85" y="109" text-anchor="middle" font-size="28" font-weight="700" fill="#4A0D20">${subject ? firstLetter(subject.name) : '+'}</text>
        </svg>
        <strong>${isOver ? 'এবার ছেড়ে দিন' : 'PDF টেনে এনে ছাড়ুন, বা চাপ দিয়ে বাছুন'}</strong>
        <span>ছোট-বড় একসঙ্গে দেওয়া যাবে। ৯৪ MB-র বড় হলে কম্পিউটারে "Big PDF helper" চালু রাখুন।</span>
      </label>`;
  }
}

/** Goes through the folders to choose where a note shows. [without] is the place it already has. */
class Places extends Component {
  state = { at: '' };

  render({ catalog, without, chosen, toggle }, { at }) {
    const [examId, ...ids] = at.split('/');
    const list = at ? foldersIn(catalog, examId, ids.join('/')) : catalog.exams;
    const mark = (place, name) => place !== without && html`
      <button type="button" key=${`mark ${place}`} class=${chosen.includes(place) ? 'on' : ''} aria-pressed=${chosen.includes(place)}
        onClick=${() => toggle(place)}>${name}</button>`;
    return html`
      <div class="places in">
        ${chosen.length > 0 && html`<div>
          <strong>যেখানে দেখাবে</strong>
          <div class="wrap">${chosen.map((place) => mark(place, placeName(catalog, place)))}</div>
        </div>`}
        <div>
          <div class="row">
            ${at && html`<${Round} icon="back" label="এক ধাপ পিছনে" onClick=${() => this.setState({ at: outerOf(at) })} />`}
            <strong class="grow">${at ? placeName(catalog, at) : 'আরও জায়গা বাছুন'}</strong>
          </div>
          <div class="wrap">
            ${ids.length > 0 && mark(at, 'এই ফোল্ডারেই')}
            ${list.map((item) => {
              const place = inside(at, item.id);
              const isOpen = at ? item.folders?.length > 0 : item.subjects.length > 0;
              if (!isOpen) return at && mark(place, item.name);
              return html`<button type="button" key=${place} class="opens" onClick=${() => this.setState({ at: place })}>${item.name}<${Icon} name="next" box="16" /></button>`;
            })}
          </div>
        </div>
      </div>`;
  }
}

function placesText(catalog, places) {
  const more = places.length > 1 ? ` · আরও ${bn(places.length - 1)} জায়গায়` : '';
  return placeName(catalog, places[0]) + more;
}

const percentOf = (item) => Math.min(100, Math.floor((item.sent / sealedSize(item.file.size)) * 100));

function Item({ item, app, catalog }) {
  const { id, status, title, file, replaces } = item;
  const percent = percentOf(item);
  const note = item.note || {
    ready: () => `${size(file.size)} · তোলার জন্য তৈরি${isBig(sealedSize(file.size)) ? ' · Big PDF helper লাগবে' : ''}`,
    up: () => (percent === 100 ? 'সেভ হচ্ছে…'
      : percent ? `${bn(percent)}% · ${size(file.size)}-এর মধ্যে ${size(item.sent)} উঠেছে` : 'অপেক্ষায় আছে'),
    done: () => `${replaces ? 'নতুন version উঠেছে' : 'হয়ে গেছে'} · ${placesText(catalog, item.places)}`,
  }[status]?.();
  const badge = { ready: 'PDF', up: `${bn(percent)}%` }[status] ?? '!';
  const offset = status === 'done' ? 0 : 132 - 1.32 * percent;
  return html`
    <div class="item in ${status === 'failed' ? 'bad' : status}"><div class="row">
      <div class="ring" aria-hidden="true">
        <svg width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" />
          ${['up', 'done'].includes(status) && html`<circle cx="24" cy="24" r="21" stroke-dashoffset=${offset} />`}</svg>
        ${status === 'done' ? html`<${Icon} name="tick" width="3" box="26" class="pop" />` : html`<span>${badge}</span>`}
      </div>
      <div class="grow">
        ${status === 'ready'
          ? html`<input class="field" aria-label="নোটের নাম" value=${title} onInput=${(e) => app.edit(id, { title: e.target.value })} />`
          : html`<strong class="name">${title}</strong>`}
        <div class="small" role="status">${note}</div>
      </div>
      ${status === 'failed' && html`<${Round} icon="again" label="আবার তুলুন" onClick=${() => app.uploadAgain(id)} />`}
      ${!(status === 'up' && percent === 100) && html`
        <${Round} icon="cross" look="quiet" label=${status === 'up' ? 'তোলা থামান' : 'তালিকা থেকে বাদ দিন'}
          onClick=${() => app.takeOut(id)} />`}
    </div></div>`;
}

function Go({ app, state, catalog }) {
  const { queue, exam, subject } = state;
  const count = (status) => queue.filter((item) => item.status === status).length;
  const ready = count('ready');
  const busy = count('up') > 0;
  const allDone = !ready && !busy && count('done') > 0 && !count('failed');
  const run = queue.filter((item) => ['up', 'done'].includes(item.status));
  const total = run.reduce((sum, item) => sum + sealedSize(item.file.size), 0);
  const sent = run.reduce((sum, item) => sum + (item.status === 'done' ? sealedSize(item.file.size) : item.sent), 0);
  const text = busy ? 'উঠছে, page বন্ধ করবেন না'
    : ready && !subject ? 'আগে একটা ফোল্ডার যোগ করুন'
      : ready ? `${placeName(catalog, `${exam}/${subject}`)}, ${bn(ready)}টা PDF তুলুন`
        : allDone ? 'সব উঠে গেছে' : 'আগে PDF বাছুন';
  return html`
    <button type="button" class="go ${busy ? 'busy' : allDone ? 'done' : ''}" disabled=${busy || !ready || !subject}
      onClick=${app.upload}>
      ${busy && html`<i style=${{ width: `${(sent / total) * 100}%` }} />`}<span>${text}</span>
    </button>`;
}

/** "৯টা ফোল্ডার · ২টা নোট", the way the app says what is in a folder. */
const contents = (folders, notes) => [folders && `${bn(folders)}টা ফোল্ডার`, (notes || !folders) && `${bn(notes)}টা নোট`]
  .filter(Boolean).join(' · ');

/** The folders and notes the way the app shows them, with buttons to delete what is not needed. */
class Notes extends Component {
  // asking: the folder that is about to be deleted
  state = { at: '', find: '', limit: SHOWN, editing: null, asking: null, highestFirst: true };

  open = (at) => this.setState({ at, find: '', limit: SHOWN, editing: null });

  render({ app, catalog, notes, removed }, { at, find, limit, asking, highestFirst }) {
    const nameOf = (note) => `${note.title} ${note.places.map((place) => placeName(catalog, place)).join(' ')}`;
    const here = browse(catalog, notes, at);
    const isFinding = find.trim() !== '';
    const found = isFinding ? notes.filter((note) => matches(find.trim(), nameOf(note))) : here.notes;
    const folders = isFinding ? [] : sortClasses(here.folders, highestFirst);
    const outer = outerOf(at);
    return html`
      <section class="card notes">
        <h2>আগে তোলা নোট</h2>
        <input type="search" class="field search" aria-label="নোট খুঁজুন" placeholder="সব ফোল্ডারে খুঁজুন" value=${find}
          onInput=${(event) => this.setState({ find: event.target.value, limit: SHOWN })} />
        ${at && !isFinding && html`
          <div class="place row">
            <${Round} icon="back" label="এক ধাপ পিছনে" onClick=${() => this.open(outer)} />
            <div class="grow">
              <h3>${nameOfLast(catalog, at)}</h3>
              <p class="small">${[outer && placeName(catalog, outer), contents(folders.length, folders.length ? 0 : found.length)]
                .filter(Boolean).join(' · ')}</p>
            </div>
          </div>`}
        ${areClasses(folders) && html`
          <button type="button" class="pill order" onClick=${() => this.setState({ highestFirst: !highestFirst })}>
            <${Icon} name="sort" />${highestFirst ? 'বড় ক্লাস আগে' : 'ছোট ক্লাস আগে'}</button>`}
        ${folders.length > 0 && html`<div class="folders">${folders.map((folder) => this.folder(folder, !at, isHidden(catalog, folder.place)))}</div>`}
        <div>${found.slice(0, limit).map((note) => this.note(app, catalog, note, isFinding ? '' : at))}</div>
        ${!found.length && !folders.length && html`<p class="soft">${isFinding ? 'এই নামে কোনো নোট নেই।' : 'এই ফোল্ডারে কোনো নোট নেই।'}</p>`}
        ${found.length > limit && html`
          <button type="button" class="pill" onClick=${() => this.setState({ limit: limit + SHOWN })}>আরও দেখুন (${bn(found.length - limit)})</button>`}
        ${removed && html`
          <div class="message between undo in" role="status">
            <span>${removed.name} মুছে গেছে</span>
            <button type="button" class="pill warn" onClick=${app.undo}>ফিরিয়ে আনুন</button>
          </div>`}
        ${asking && this.question(app, catalog, notes, asking)}
      </section>`;
  }

  /** The card of a folder, as in the app. An exam has its picture on it, and no button to delete it. */
  folder({ place, name, icon, isKnown, folders, notes }, isExam, isOff) {
    const picture = ICONS.includes(icon) ? icon : 'book';
    const letter = classNumber(name) ?? firstLetter(name);
    return html`
      <div key=${place} class="folder">
        <button type="button" onClick=${() => this.open(place)}>
          ${isExam
            ? html`<${Icon} name=${picture} box="96" width="1.4" class="picture" /><span class="badge"><${Icon} name=${picture} box="24" /></span>`
            : html`<span class="big ${letter.length > 3 ? 'long' : ''}" aria-hidden="true">${letter}</span>`}
          <strong>${name}</strong>
          <span class="small">${isOff ? 'বন্ধ · ' : ''}${contents(folders, notes)}</span>
        </button>
        ${!isExam && isKnown && html`
          <${Round} icon="bin" label="${name}: মুছুন" onClick=${() => this.setState({ asking: { place, name } })} />`}
      </div>`;
  }

  question(app, catalog, notes, { place, name }) {
    const [examId, ...ids] = place.split('/');
    const count = (list) => list.reduce((sum, folder) => sum + 1 + count(folder.folders ?? []), 0);
    const folders = count(foldersIn(catalog, examId, ids.join('/')));
    const gone = onlyIn(notes, place).length;
    const busy = app.isUploadingTo(place);
    const close = () => this.setState({ asking: null });
    return html`
      <dialog class="stack" aria-label="ফোল্ডার মুছবেন?" ref=${(dialog) => dialog && !dialog.open && dialog.showModal()} onClose=${close}>
        <h2>“${name}” ফোল্ডারটা মুছবেন?</h2>
        <p>${busy ? 'এই ফোল্ডারে এখন নোট উঠছে। ওঠা শেষ হলে মুছুন।'
          : folders || gone ? `ভেতরের সবও মুছে যাবে: ${contents(folders, gone)}। অ্যাপেও আর দেখাবে না।`
            : 'ফোল্ডারটা অ্যাপেও আর দেখাবে না।'}</p>
        <button type="button" class="pill big" onClick=${close}>না, থাকুক</button>
        ${!busy && html`
          <button type="button" class="pill big delete" onClick=${() => { close(); app.removeFolder(place, name); }}>মুছুন</button>`}
      </dialog>`;
  }

  /** One note. In the folder [at] it only tells in which other places it is. */
  note(app, catalog, note, at) {
    const { file, title, places } = note;
    const { editing } = this.state;
    const draft = editing?.file === file ? editing : null;
    const main = at || places[0];
    const others = places.filter((place) => place !== at).map((place) => placeName(catalog, place)).join(', ');
    const [examId, ...ids] = main.split('/');
    const index = foldersIn(catalog, examId, ids.slice(0, -1).join('/')).findIndex((folder) => folder.id === ids.at(-1));
    const when = day(note.uploaded);
    const about = [at ? others && `আরও আছে: ${others}` : placesText(catalog, places), size(note.size), when, !note.isSealed && 'encrypt করা নয়'];
    const save = () => {
      const name = draft.title.trim().normalize('NFC') || title;
      if (name !== title || String(draft.places) !== String(places)) app.editNote(file, { title: name, places: draft.places });
      this.setState({ editing: null });
    };
    const toggle = (place) => {
      const chosen = draft.places.includes(place) ? draft.places.filter((p) => p !== place) : [...draft.places, place];
      if (chosen.length) this.setState({ editing: { ...draft, places: chosen } });
    };
    return html`
      <div key=${file} class="note ${when === 'এইমাত্র' ? 'fresh in' : ''}">
        <div class="row">
          <span class="letter" aria-hidden="true" style=${letterColor(index)}>${firstLetter(nameOfLast(catalog, main))}</span>
          <div class="grow">
            ${draft
              ? html`<input ref=${focus} class="field new" aria-label="নতুন নাম" value=${draft.title}
                  onInput=${(event) => this.setState({ editing: { ...draft, title: event.target.value } })}
                  onKeyDown=${(event) => {
                    if (event.key === 'Enter') save();
                    if (event.key === 'Escape') this.setState({ editing: null });
                  }} />`
              : html`<strong class="name">${title}</strong>`}
            <span class="small soft">${about.filter(Boolean).join(' · ')}</span>
          </div>
          ${draft
            ? html`<${Round} icon="tick" look="filled" label="ঠিক আছে" onClick=${save} />`
            : html`<div class="row" style="gap: 0">
                <${Round} icon="pen" label="নাম বা জায়গা বদলান" onClick=${() => this.setState({ editing: { file, title, places } })} />
                <${Round} icon="again" label="নতুন version দিন" onClick=${() => this.pick((pdf) => app.replace(note, pdf))} />
                <${Round} icon="bin" look="danger" label="মুছুন" onClick=${() => app.remove(file)} />
              </div>`}
        </div>
        ${draft && html`<${Places} catalog=${catalog} chosen=${draft.places} toggle=${toggle} />`}
      </div>`;
  }

  /** Asks for one PDF. */
  pick(use) {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/pdf,.pdf' });
    input.onchange = () => input.files[0] && use(input.files[0]);
    input.click();
  }
}
