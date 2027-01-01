import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import qrcode from 'qrcode-generator';
import logo from './logo.svg?raw';
import {
  app,
  store,
  TEAM_TOKEN,
  DRAFT_PREFIX,
  link,
  STEPS,
  stepIndexOf,
  useScripts,
  useStoreUpdates,
  isReady,
  scriptDocs,
  canEdit,
  newId,
  parseScript,
  formatDuration,
  timeAgo,
  describeTime,
  TIMES,
  toUrl,
  attachmentName,
  attachmentUrl,
  openFile,
  upload,
  MAX_FILE_SIZE,
  useBell,
  bellOn,
  bellOff,
  toast,
  share,
  plainText,
  shareScript,
  scripts,
  install,
  useInstall,
  savePdf,
} from './lib.js';

const ICONS = {
  back: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4',
  team: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 19c.5-3.500 3-5 6-5s5.500 1.500 6 5M16 5.500a3 3 0 0 1 0 5M18 14.500c1.700.8 2.700 2.300 3 4.500',
  edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3',
  bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.500-5.500L12 7.500M14 10a4 4 0 0 0-6-.5l-3 3A4 4 0 0 0 10.500 18l1.500-1.500',
  clip: 'M19 11l-7.500 7.500a4.500 4.500 0 0 1-6.500-6.500L12.500 4.500a3 3 0 0 1 4.500 4.500L9.500 16.500a1.500 1.500 0 0 1-2-2L14 8',
  bulb: 'M9 17.500h6M10 21h4M9 17.500c0-2.500-3-3.500-3-7.500a6 6 0 0 1 12 0c0 4-3 5-3 7.500',
  bell: 'M6 17h12l-1.500-2.500V11a4.500 4.500 0 0 0-9 0v3.500zM10.500 20h3',
  cam: 'M4 8h11v9H4zM15 11l5-3v9l-5-3',
  menu: 'M4 7h16M4 12h16M4 17h16',
  down: 'M7 10l5 5 5-5',
  log: 'M12 7v5l3.500 2M12 4a8 8 0 1 1-7.500 5.200M4 4.500v5h5',
  file: 'M7 3h7l4 4v14H7zM14 3v4h4M12.500 11v6M10 14.500l2.500 2.500 2.500-2.500',
  key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12l8-8M16 7l3 3',
  out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  app: 'M7 3h10v18H7zM12 7v6M9.500 11l2.500 2.500 2.500-2.500',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  send: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
  more: 'M12 5.500v.01M12 12v.01M12 18.500v.01',
  flip: 'M12 4v16M9 8l-5 4 5 4zM15 8l5 4-5 4z',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  close: 'M6 6l12 12M18 6L6 18',
};

// The line icons, drawn from ICONS above.
const Icon = ({ name }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);
const Logo = () => <span className="logo" data-logo dangerouslySetInnerHTML={{ __html: logo }} />;

// "3 scripts" in Arabic, where the word changes with the number.
const countText = (count) =>
  count === 0
    ? 'ولا سكريبت'
    : count === 1
      ? 'سكريبت واحد'
      : count === 2
        ? 'سكريبتين'
        : count < 11
          ? count + ' سكريبتات'
          : count + ' سكريبت';

// A window over the page. `sheet` slides it up from the bottom on phones.
function Dialog({ onClose, label, children, wide, sheet }) {
  const dialogRef = useRef();
  useEffect(() => {
    dialogRef.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className={wide ? 'wide' : sheet ? 'bot' : ''}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current.close();
      }}
    >
      <div className="dlg">
        <header>
          <h2>{label}</h2>
          <button className="ic" aria-label="إغلاق" onClick={() => dialogRef.current.close()}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

// The five stations. The 3D route draws the line and rings behind these real buttons.
function Stations({ value, onPick, counts, disabled, label }) {
  return (
    <div className="stops" role="radiogroup" aria-label={label}>
      {STEPS.map(([stepKey, stepName], index) => (
        <button
          key={stepKey}
          role="radio"
          aria-checked={value === index}
          disabled={disabled}
          onClick={() => onPick(index)}
        >
          <i aria-hidden="true" />
          <span>{stepName}</span>
          {counts && <b>{counts[index]}</b>}
        </button>
      ))}
    </div>
  );
}

// Shown only while the device is offline.
function ConnectionNotice() {
  useStoreUpdates();
  const waitingCount = store.waiting();
  return store.online ? null : (
    <p className="net" role="status">
      {waitingCount
        ? 'ما في اتصال، شغلك محفوظ عالجهاز وبيوصل للفريق لما يرجع النت'
        : 'ما في اتصال، عم تشوف آخر نسخة محفوظة'}
    </p>
  );
}

// The home page: the route, search, and the list of scripts.
export function Home() {
  const allScripts = useScripts();
  useStoreUpdates();
  const [selectedStep, setSelectedStep] = useState(-1);
  const [query, setQuery] = useState('');
  const [tip, setTip] = useState(null);
  const [openDialog, setOpenDialog] = useState('');
  const hero = useRef();
  const counts = STEPS.map((_, index) => allScripts.filter((script) => stepIndexOf(script) === index).length);
  const shownScripts = allScripts.filter(
    (script) =>
      (selectedStep < 0 || stepIndexOf(script) === selectedStep) &&
      (!query.trim() ||
        [script.title, script.body].join(' ').toLowerCase().includes(query.trim().toLowerCase())),
  );
  useEffect(() => {
    app.scene?.select(selectedStep);
  }, [selectedStep]);
  useEffect(() => {
    document.title = 'سكريبتات TechRoute';
  }, []);
  const beadNear = (event) => app.scene?.near(event.clientX, event.clientY);
  const toggleStep = (stepIndex) => setSelectedStep((current) => (current === stepIndex ? -1 : stepIndex));
  return (
    <main className="home">
      <header className="bar rise">
        <Logo />
        {TEAM_TOKEN && <span className="me">{store.team?.name}</span>}
        <button className="btn" aria-haspopup="dialog" onClick={() => setOpenDialog('menu')}>
          <Icon name="menu" />
          القائمة
        </button>
      </header>
      <section
        className="hero"
        ref={hero}
        data-route
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse') return;
          const bead = beadNear(event);
          setTip(
            bead && !event.target.closest('button')
              ? {
                  x: bead.screenX,
                  y: bead.screenY,
                  title: scripts().find((script) => script.id === bead.id)?.title || 'بدون عنوان',
                }
              : null,
          );
        }}
        onPointerLeave={() => setTip(null)}
        onClick={(event) => {
          if (event.target.closest('button')) return;
          const bead = beadNear(event);
          if (bead) app.go(link.script(bead.id));
        }}
        style={{ cursor: tip ? 'pointer' : '' }}
      >
        <h1 className="rise">{allScripts.length ? 'وين وصلت سكريبتاتنا' : 'ابدأ بأول سكريبت'}</h1>
        <Stations label="فرز حسب المرحلة" value={selectedStep} onPick={toggleStep} counts={counts} />
      </section>
      {tip && (
        <span className="tip" style={{ left: tip.x, top: tip.y }}>
          {tip.title}
        </span>
      )}
      <div className="body">
        <ConnectionNotice />
        <Install />
        <ReminderNudge onOpen={() => setOpenDialog('bell')} />
        <div className="tools rise">
          <label className="find">
            <Icon name="find" />
            <input
              type="search"
              placeholder="دوّر"
              aria-label="دوّر بالعنوان أو النص"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {canEdit() && (
            <button className="cta" onClick={() => setOpenDialog('new')}>
              <Icon name="plus" />
              سكريبت جديد
            </button>
          )}
          {canEdit() && (
            <button className="btn" onClick={() => setOpenDialog('idea')}>
              <Icon name="bulb" />
              فكرة جديدة
            </button>
          )}
        </div>
        <p className="sum rise">
          {selectedStep < 0
            ? countText(shownScripts.length)
            : `${countText(shownScripts.length)} بحالة «${STEPS[selectedStep][1]}»`}
          {selectedStep >= 0 && <button onClick={() => setSelectedStep(-1)}>اعرض الكل</button>}
        </p>
        <ul className="list rise">
          {shownScripts.map((script) => (
            <ScriptRow key={script.id} script={script} />
          ))}
        </ul>
        {!shownScripts.length && (
          <p className="none rise">
            {!isReady()
              ? 'عم حمّل السكريبتات'
              : query || selectedStep >= 0
                ? 'ما في شي هون، جرّب كلمة أو حالة تانية'
                : canEdit()
                  ? 'اكبس «سكريبت جديد» واكتب أول واحد'
                  : 'لسا ما في سكريبتات، بتظهر هون أول ما الفريق يكتبها'}
          </p>
        )}
      </div>
      {openDialog === 'new' && <NewScript onClose={() => setOpenDialog('')} />}
      {openDialog === 'idea' && <NewScript idea onClose={() => setOpenDialog('')} />}
      {openDialog === 'menu' && (
        <Menu
          pick={setOpenDialog}
          onClose={() => setOpenDialog((current) => (current === 'menu' ? '' : current))}
        />
      )}
      {openDialog === 'bell' && <Bell onClose={() => setOpenDialog('')} />}
      {openDialog === 'log' && <History onClose={() => setOpenDialog('')} />}
      {openDialog === 'pw' && <Password onClose={() => setOpenDialog('')} />}
    </main>
  );
}

// One script or idea in the list, with its buttons.
function ScriptRow({ script }) {
  const stepIndex = stepIndexOf(script);
  const firstLine = useMemo(
    () =>
      parseScript(script.body)
        .parts.find((part) => part.text.trim())
        ?.text.trim()
        .split('\n')[0],
    [script.body],
  );
  const [isChoosingStep, setIsChoosingStep] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const times = ['shoot', 'due']
    .map((field) => [field, describeTime(script, field)])
    .filter(([field, time]) => time && !(field === 'shoot' && time.done));
  return (
    <li className="row">
      <a href={link.script(script.id)}>
        <b>{script.title || 'بدون عنوان'}</b>
        {(firstLine || !script.att?.length) && <small>{firstLine || 'لسا فاضي'}</small>}
        <time>
          {script.by ? script.by + '، ' : ''}
          {timeAgo(script.updatedAt)}
        </time>
        {times.map(([field, time]) => (
          <span key={field} className={'when' + (time.late ? ' late' : '')}>
            <Icon name={field === 'due' ? 'send' : 'cam'} />
            {time.text}
          </span>
        ))}
      </a>
      <AttachmentList list={script.att} />
      <div className="do">
        {canEdit() ? (
          <button
            className="state"
            data-st={stepIndex}
            aria-label={`الحالة ${STEPS[stepIndex][1]}، غيّرها`}
            onClick={() => setIsChoosingStep(true)}
          >
            <i aria-hidden="true" />
            {STEPS[stepIndex][1]}
            <Icon name="down" />
          </button>
        ) : (
          <span className="state" data-st={stepIndex}>
            <i aria-hidden="true" />
            {STEPS[stepIndex][1]}
          </span>
        )}
        <button className="state" onClick={() => shareScript(script)}>
          <Icon name="link" />
          شارك
        </button>
        {canEdit() && (
          <>
            <a className="state" href={link.script(script.id)}>
              <Icon name="edit" />
              عدّل
            </a>
            <button className="state bad" onClick={() => setIsDeleting(true)}>
              <Icon name="bin" />
              احذف
            </button>
          </>
        )}
      </div>
      {isDeleting && <Remove script={script} onClose={() => setIsDeleting(false)} />}
      {isChoosingStep && (
        <Dialog label="وين صار هالسكريبت؟" onClose={() => setIsChoosingStep(false)}>
          <p>{script.title || 'بدون عنوان'}</p>
          <div className="states">
            {STEPS.map(([stepKey, stepName], index) => (
              <button
                key={stepKey}
                className="state"
                data-st={index}
                aria-pressed={index === stepIndex}
                onClick={async () => {
                  setIsChoosingStep(false);
                  if (index !== stepIndex) {
                    try {
                      await scriptDocs.doc(script.id).update({ status: stepKey, updatedAt: Date.now() });
                      toast(`صار «${stepName}»`);
                    } catch {
                      toast('ما تغيّرت، تأكد من النت');
                    }
                  }
                }}
              >
                <i aria-hidden="true" />
                {stepName}
                {index === stepIndex && <Icon name="check" />}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </li>
  );
}

// Asks before deleting, and offers to undo afterwards.
function Remove({ script, onClose, before }) {
  async function removeScript() {
    const backup = { ...script };
    delete backup.id;
    before?.(true);
    try {
      await scriptDocs.doc(script.id).delete();
      try {
        localStorage.removeItem(DRAFT_PREFIX + script.id);
      } catch {}
    } catch {
      before?.(false);
      return toast('ما انحذف، تأكد من النت');
    }
    onClose();
    if (before) app.go(link.home);
    toast('انحذف السكريبت', 'تراجع', () => scriptDocs.doc(script.id).set(backup, true));
  }
  return (
    <Dialog label="تحذف هالسكريبت؟" onClose={onClose}>
      <p>
        «{script.title || 'بدون عنوان'}» بيختفي من عند كل الفريق، والأدمن بيقدر يرجّعه من السجل خلال 24 ساعة
      </p>
      <div className="acts">
        <button className="btn bad" onClick={removeScript}>
          احذف
        </button>
        <button className="btn" onClick={onClose}>
          خلّيه
        </button>
      </div>
    </Dialog>
  );
}

// A date and time box: `shoot` is filming, `due` is publishing.
const TimeField = ({ field, value, onChange, disabled }) => (
  <label className="at">
    <Icon name={field === 'due' ? 'send' : 'cam'} />
    <span>{TIMES[field]}</span>
    <input
      type="datetime-local"
      disabled={disabled}
      value={value || ''}
      onChange={(event) => onChange({ [field]: event.target.value })}
    />
    {value && !disabled && (
      <button
        type="button"
        className="ic"
        aria-label={'شيل ' + TIMES[field]}
        onClick={(event) => {
          event.preventDefault();
          onChange({ [field]: '' });
        }}
      >
        <Icon name="close" />
      </button>
    )}
  </label>
);

// Links and files on an idea or a script.
function AttachmentList({ list, onRemove }) {
  const [openImage, setOpenImage] = useState(null);
  if (!list?.length) return null;
  return (
    <div className="atts">
      {list.map((attachment, index) => (
        <span key={index} className="att">
          {attachment.u ? (
            <a
              href={attachmentUrl(attachment)}
              target="_blank"
              rel="noopener noreferrer"
              title={attachment.u}
            >
              <Icon name="link" />
              <span>{attachmentName(attachment)}</span>
            </a>
          ) : (
            <button
              type="button"
              title={attachment.name}
              onClick={() =>
                /^image\/(png|jpeg|webp|gif|avif)$/.test(attachment.type)
                  ? setOpenImage(attachment)
                  : openFile(attachment)
              }
            >
              <Icon name="clip" />
              <span>{attachment.name}</span>
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              className="x"
              aria-label={'شيل ' + attachmentName(attachment)}
              onClick={() => onRemove(index)}
            >
              <Icon name="close" />
            </button>
          )}
        </span>
      ))}
      {openImage &&
        createPortal(
          <Dialog label={openImage.name} wide onClose={() => setOpenImage(null)}>
            <img className="pic" src={attachmentUrl(openImage)} alt={openImage.name} />
            <div className="acts">
              <button className="btn" onClick={() => openFile(openImage)}>
                افتحها لحالها
              </button>
            </div>
          </Dialog>,
          document.body,
        )}
    </div>
  );
}

// The same list, with a box to add links and files.
function AttachmentEditor({ list = [], onChange, pendingLink }) {
  const [linkText, setLinkText] = useState('');
  const [uploadProgress, setUploadProgress] = useState('');
  const fileInput = useRef();
  const currentList = useRef(list);
  currentList.current = list;
  const changeLink = (text) => {
    setLinkText(text);
    if (pendingLink) pendingLink.current = text;
  };
  const addAttachment = (attachment) => {
    currentList.current = [...currentList.current, attachment];
    onChange(currentList.current);
  };
  function addLink() {
    if (!linkText.trim()) return;
    const url = toUrl(linkText);
    if (!url) return toast('الرابط مو مكتوب صح');
    addAttachment({ u: url });
    changeLink('');
  }
  async function uploadFiles(event) {
    const chosenFiles = [...event.target.files];
    event.target.value = '';
    for (const file of chosenFiles) {
      if (file.size > MAX_FILE_SIZE) {
        toast('الملف أكبر من 25 ميغا، ارفعه عالدرايف والصق رابطه');
        continue;
      }
      if (!file.size) {
        toast('الملف فاضي');
        continue;
      }
      setUploadProgress('0%');
      try {
        addAttachment(await upload(file, (percent) => setUploadProgress(percent + '%')));
      } catch (error) {
        toast(error.message === 'full' ? 'امتلت مساحة الملفات، استخدم رابط' : 'ما انرفع الملف، تأكد من النت');
      }
    }
    setUploadProgress('');
  }
  return (
    <div className="attach">
      <AttachmentList
        list={list}
        onRemove={(index) => onChange(list.filter((_, otherIndex) => otherIndex !== index))}
      />
      <div className="put">
        <input
          type="text"
          inputMode="url"
          dir="auto"
          aria-label="رابط"
          placeholder="الصق رابط"
          value={linkText}
          onChange={(event) => changeLink(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addLink();
            }
          }}
        />
        {linkText.trim() ? (
          <button type="button" onClick={addLink}>
            <Icon name="plus" />
            حطه
          </button>
        ) : (
          <button type="button" disabled={!!uploadProgress} onClick={() => fileInput.current.click()}>
            <Icon name="clip" />
            {uploadProgress ? 'عم يترفع ' + uploadProgress : 'أرفق ملف'}
          </button>
        )}
        <input ref={fileInput} type="file" multiple hidden onChange={uploadFiles} />
      </div>
    </div>
  );
}

// What is typed here survives closing the card by mistake.
function NewScript({ idea, onClose }) {
  const draftKey = DRAFT_PREFIX + (idea ? 'new-idea' : 'new');
  const [draft, setDraft] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(draftKey)) || {};
    } catch {
      return {};
    }
  });
  const [isBusy, setIsBusy] = useState(false);
  const pendingLink = useRef('');
  const currentDraft = useRef(draft);
  const updateDraft = (changes) => {
    currentDraft.current = { ...currentDraft.current, ...changes };
    setDraft(currentDraft.current);
    try {
      localStorage.setItem(draftKey, JSON.stringify(currentDraft.current));
    } catch {}
  };
  async function addScript(event) {
    event.preventDefault();
    if (isBusy) return;
    const attachments = [...(draft.att || [])];
    const linkText = pendingLink.current.trim();
    if (linkText) {
      const url = toUrl(linkText);
      if (!url) return toast('الرابط مو مكتوب صح');
      attachments.push({ u: url });
    }
    let title = (draft.title || '').trim();
    const body = draft.body || '';
    if (!title && !body.trim() && !attachments.length)
      return toast(idea ? 'اكتب الفكرة أو حط رابط أو ملف' : 'اكتب شي أول');
    if (idea && !title) title = body.trim().split('\n')[0].slice(0, 80) || attachmentName(attachments[0]);
    setIsBusy(true);
    const now = Date.now();
    try {
      await scriptDocs.doc(newId()).set({
        title,
        body,
        due: draft.due || '',
        shoot: draft.shoot || '',
        att: attachments,
        status: idea ? 'idea' : 'draft',
        createdAt: now,
        updatedAt: now,
      });
    } catch {
      setIsBusy(false);
      return toast('ما انحفظ، تأكد من النت');
    }
    try {
      localStorage.removeItem(draftKey);
    } catch {}
    onClose();
    toast(idea ? 'انضافت الفكرة' : 'انضاف السكريبت');
  }
  return (
    <Dialog label={idea ? 'فكرة جديدة' : 'سكريبت جديد'} onClose={onClose} wide>
      <form className="card" onSubmit={addScript}>
        <input
          aria-label="العنوان"
          placeholder={idea ? 'شو الفكرة؟' : 'العنوان'}
          maxLength={200}
          autoFocus
          value={draft.title || ''}
          onChange={(event) => updateDraft({ title: event.target.value })}
        />
        <textarea
          aria-label={idea ? 'ملاحظات' : 'نص السكريبت'}
          placeholder={idea ? 'ملاحظات، إذا بدك' : 'اكتب السكريبت هون'}
          rows={idea ? 4 : 5}
          value={draft.body || ''}
          onChange={(event) => updateDraft({ body: event.target.value })}
        />
        {idea ? (
          <AttachmentEditor
            list={draft.att}
            onChange={(attachments) => updateDraft({ att: attachments })}
            pendingLink={pendingLink}
          />
        ) : (
          <>
            <TimeField field="shoot" value={draft.shoot} onChange={updateDraft} />
            <TimeField field="due" value={draft.due} onChange={updateDraft} />
          </>
        )}
        <button className="cta" disabled={isBusy}>
          <Icon name="plus" />
          {idea ? 'أضف الفكرة' : 'أضف السكريبت'}
        </button>
      </form>
    </Dialog>
  );
}

// The main menu. Some items are for the admin only.
function Menu({ pick, onClose }) {
  const [lastVersion, setLastVersion] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const installState = useInstall();
  const bellState = useBell();
  const scriptCount = scripts().length;
  useEffect(() => {
    if (!TEAM_TOKEN)
      store.api('history').then(
        (result) => setLastVersion(result.versions[0]),
        () => {},
      );
  }, []);
  const MenuItem = ({ icon, title, hint, ...buttonProps }) => (
    <button {...buttonProps}>
      <Icon name={icon} />
      <span>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
  return (
    <Dialog label="القائمة" onClose={onClose} sheet>
      <nav className="nav">
        {!TEAM_TOKEN && (
          <MenuItem
            icon="team"
            title="شارك مع الفريق"
            hint="مين بيشوف ومين بيعدّل"
            onClick={() => {
              onClose();
              app.go(link.team);
            }}
          />
        )}
        {!TEAM_TOKEN && (
          <MenuItem
            icon="log"
            title="السجل"
            hint={
              lastVersion
                ? `آخر شي: ${lastVersion.name} ${ACTION_NAMES[lastVersion.act]} «${lastVersion.title || 'بدون عنوان'}» ${timeAgo(lastVersion.at)}`
                : 'مين عدّل وشو تغيّر'
            }
            onClick={() => pick('log')}
          />
        )}
        <MenuItem
          icon="bell"
          title="التذكيرات"
          hint={{ on: 'شغالة عهالجهاز', off: 'إشعار قبل التصوير والنزول' }[bellState] || 'مو مفعّلة عهالجهاز'}
          onClick={() => pick('bell')}
        />
        <MenuItem
          icon="file"
          title={isBusy ? 'عم جهّز الملف' : 'نزّل السكريبتات PDF'}
          hint={scriptCount ? countText(scriptCount) + ' بملف واحد' : 'لسا ما في سكريبتات'}
          disabled={isBusy || !scriptCount}
          onClick={async () => {
            setIsBusy(true);
            await savePdf(
              [...scripts()].sort((first, second) => stepIndexOf(first) - stepIndexOf(second)),
              true,
            );
            setIsBusy(false);
            onClose();
          }}
        />
        {installState === 'ready' && (
          <MenuItem
            icon="app"
            title="نزّل التطبيق"
            hint="بيصير أيقونة على جهازك"
            onClick={() => {
              install();
              onClose();
            }}
          />
        )}
        {!TEAM_TOKEN && <MenuItem icon="key" title="غيّر كلمة المرور" onClick={() => pick('pw')} />}
        {!TEAM_TOKEN && (
          <MenuItem
            icon="out"
            title={isSigningOut ? 'عم نطلّعك' : 'تسجيل خروج'}
            disabled={isSigningOut}
            onClick={async () => {
              setIsSigningOut(true);
              await signOut();
              setIsSigningOut(false);
            }}
          />
        )}
      </nav>
    </Dialog>
  );
}

async function signOut() {
  if (store.waiting() && !confirm('في شغل لسا ما وصل للسيرفر وبيضيع إذا طلعت، تطلع؟')) return;
  try {
    await store.api('logout', {});
  } catch (error) {
    if (error.code !== 'signin') return toast('ما في اتصال');
  }
  await store.wipe();
  store.onsignin('signin');
}

// Reminders for shooting and publishing times, switched on per device.
function Bell({ onClose }) {
  const bellState = useBell();
  const [isBusy, setIsBusy] = useState(false);
  const withBusy = (action) => async () => {
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      toast(
        error.code === 'push' ? 'تفعّلت، بس إشعار التجربة ما وصل' : 'ما زبطت، تأكد من النت وجرّب مرة تانية',
      );
    }
    setIsBusy(false);
  };
  return (
    <Dialog label="التذكيرات" onClose={onClose}>
      <p>بيوصلك إشعار عهالجهاز حتى لو التطبيق مسكّر</p>
      <ul className="how when3">
        <li>قبل بيوم، الساعة 6 المسا</li>
        <li>بنفس اليوم، الساعة 9 الصبح</li>
        <li>لما يصير الوقت</li>
      </ul>
      {bellState === 'on' ? (
        <div className="acts">
          <button className="btn" disabled={isBusy} onClick={withBusy(bellOn)}>
            ابعت إشعار تجربة
          </button>
          <button className="btn bad" disabled={isBusy} onClick={withBusy(bellOff)}>
            وقّفها
          </button>
        </div>
      ) : bellState === 'off' ? (
        <button className="cta" disabled={isBusy} onClick={withBusy(bellOn)}>
          <Icon name="bell" />
          {isBusy ? 'لحظة' : 'فعّل التذكيرات'}
        </button>
      ) : (
        <p className="err" role="status">
          {{
            denied:
              'الإشعارات مقفولة لهالتطبيق، افتح إعدادات الإشعارات بالموبايل أو المتصفح واسمحله، وارجع لهون',
            install:
              'عالآيفون لازم تنزّل التطبيق أول: زر المشاركة بـSafari، بعدها «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة',
          }[bellState] || 'هالمتصفح ما بيدعم الإشعارات، افتح التطبيق من Chrome'}
        </p>
      )}
    </Dialog>
  );
}

// Suggests reminders once a script has a time and they are still off.
function ReminderNudge({ onOpen }) {
  const bellState = useBell();
  const allScripts = useScripts();
  const [isHidden, setIsHidden] = useState(() => {
    try {
      return localStorage.getItem('no-bell') === '1';
    } catch {
      return false;
    }
  });
  if (
    isHidden ||
    !['off', 'install'].includes(bellState) ||
    !allScripts.some((script) => ['shoot', 'due'].some((field) => new Date(script[field] || 0) > Date.now()))
  )
    return null;
  return (
    <div className="inst">
      <Icon name="bell" />
      <span>
        <b>فعّل التذكيرات</b>
        <small>إشعار قبل التصوير والنزول</small>
      </span>
      <button className="cta" onClick={onOpen}>
        فعّل
      </button>
      <button
        className="ic"
        aria-label="إخفاء"
        onClick={() => {
          setIsHidden(true);
          try {
            localStorage.setItem('no-bell', '1');
          } catch {}
        }}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}

// Installing: the browser's own prompt where there is one, otherwise the two taps it takes by hand.
function Install() {
  const installState = useInstall();
  const [showSteps, setShowSteps] = useState(false);
  const [isHidden, setIsHidden] = useState(() => {
    try {
      return localStorage.getItem('no-install') === '1';
    } catch {
      return false;
    }
  });
  if (installState === 'done' || isHidden) return null;
  const installApp = async () => {
    if (!(await install())) setShowSteps(true);
  };
  const isApple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isPhone = isApple || /Android/.test(navigator.userAgent);
  return (
    <div className="inst rise">
      <img src="/icon-192.png" alt="" width="46" height="46" />
      <span>
        <b>نزّل التطبيق</b>
        <small>{isPhone ? 'بيصير أيقونة على موبايلك' : 'بيصير أيقونة على جهازك'}</small>
      </span>
      <button className="cta" onClick={installApp}>
        نزّل
      </button>
      <button
        className="ic"
        aria-label="إخفاء"
        onClick={() => {
          setIsHidden(true);
          try {
            localStorage.setItem('no-install', '1');
          } catch {}
        }}
      >
        <Icon name="close" />
      </button>
      {showSteps && (
        <Dialog label="نزّل التطبيق" onClose={() => setShowSteps(false)}>
          <ol className="how">
            {(isApple
              ? [
                  'افتح هالصفحة بمتصفح Safari',
                  'اكبس زر المشاركة، المربع اللي طالع منه سهم',
                  'اختار «إضافة إلى الشاشة الرئيسية» واكبس «إضافة»',
                ]
              : isPhone
                ? [
                    'افتح هالصفحة بمتصفح Chrome',
                    'اكبس النقاط التلاتة فوق',
                    'اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»',
                  ]
                : [
                    'افتح هالصفحة بمتصفح Chrome أو Edge',
                    'اكبس أيقونة التثبيت بآخر شريط العنوان',
                    'اكبس «تثبيت»',
                  ]
            ).map((stepText) => (
              <li key={stepText}>{stepText}</li>
            ))}
          </ol>
          <p>إذا فتحت الرابط من جوا واتساب أو انستغرام، انسخه وافتحه بالمتصفح</p>
        </Dialog>
      )}
    </div>
  );
}

// The page of one script. Typing is saved by itself after a short pause.
export function Script({ id }) {
  const allScripts = useScripts();
  const storedScript = allScripts.find((item) => item.id === id);
  useStoreUpdates();
  const [unsavedChanges, setUnsavedChanges] = useState(() => {
    let draft = {};
    try {
      draft = JSON.parse(localStorage.getItem(DRAFT_PREFIX + id)) || {};
    } catch {}
    return draft;
  }); // what was typed and not yet stored
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const textAreaRef = useRef();
  const pageRef = useRef();
  const latestChanges = useRef(unsavedChanges);
  const saveTimer = useRef();
  const deletedRef = useRef(false);
  const isReadOnly = !canEdit();
  const currentScript = { ...storedScript, ...unsavedChanges };
  const parsed = useMemo(() => parseScript(currentScript.body), [currentScript.body]);
  async function saveChanges() {
    clearTimeout(saveTimer.current);
    const changes = latestChanges.current;
    if (!Object.keys(changes).length || deletedRef.current || !scripts().some((item) => item.id === id))
      return;
    try {
      await scriptDocs.doc(id).update({ ...changes, updatedAt: Date.now() });
    } catch {
      return;
    }
    if (latestChanges.current === changes) {
      latestChanges.current = {};
      setUnsavedChanges({});
      try {
        localStorage.removeItem(DRAFT_PREFIX + id);
      } catch {}
    }
  }
  function applyChange(changes, saveNow) {
    if (isReadOnly) return;
    latestChanges.current = { ...latestChanges.current, ...changes };
    setUnsavedChanges(latestChanges.current);
    try {
      localStorage.setItem(DRAFT_PREFIX + id, JSON.stringify(latestChanges.current));
    } catch {}
    clearTimeout(saveTimer.current);
    if (saveNow) {
      saveChanges();
    } else {
      saveTimer.current = setTimeout(saveChanges, 500);
    }
  }
  useEffect(() => {
    const saveWhenHidden = () => document.hidden && saveChanges();
    document.addEventListener('visibilitychange', saveWhenHidden);
    addEventListener('pagehide', saveChanges);
    if (Object.keys(unsavedChanges).length) saveChanges();
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      removeEventListener('pagehide', saveChanges);
      saveChanges();
    };
  }, []);
  useLayoutEffect(() => {
    const textArea = textAreaRef.current;
    if (!textArea) return;
    const scrollPosition = scrollY;
    textArea.style.height = 'auto';
    textArea.style.height = textArea.scrollHeight + 'px';
    if (scrollY !== scrollPosition) scrollTo(0, scrollPosition);
  }, [currentScript.body, !!storedScript]);
  useEffect(() => {
    if (storedScript) document.title = currentScript.title || 'بدون عنوان';
  }, [currentScript.title, !storedScript]);
  if (!storedScript)
    return (
      <main className="script">
        <header className="bar">
          <a className="ic" href={link.home} aria-label="رجوع">
            <Icon name="back" />
          </a>
        </header>
        <p className="none">{isReady() ? 'هالسكريبت محذوف أو مو موجود' : 'عم حمّل السكريبت'}</p>
      </main>
    );
  const stepIndex = stepIndexOf(currentScript);
  const isWaiting = Object.keys(unsavedChanges).length || store.waiting('scripts:' + id);
  const savedText = !isWaiting ? 'محفوظ' : store.online ? 'عم يحفظ' : 'محفوظ عالجهاز';
  return (
    <main className="script" ref={pageRef}>
      <header className="bar rise">
        <a className="ic" href={link.home} aria-label="رجوع للطريق">
          <Icon name="back" />
        </a>
        <span className={'saved' + (isWaiting ? ' busy' : '')} role="status">
          {isReadOnly ? (
            'للقراءة بس'
          ) : (
            <>
              {!isWaiting && <Icon name="check" />}
              {savedText}
            </>
          )}
        </span>
        <a className="btn" href={link.shoot(id)}>
          <Icon name="play" />
          صوّر
        </a>
        <button className="ic" aria-label="شارك رابط السكريبت" onClick={() => shareScript(storedScript)}>
          <Icon name="link" />
        </button>
        <button
          className="ic"
          aria-label="خيارات"
          aria-haspopup="true"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen(!isMenuOpen)}
        >
          <Icon name="more" />
        </button>
        {isMenuOpen && (
          <>
            <div className="veil" onClick={() => setIsMenuOpen(false)} />
            <div className="menu" onClick={() => setIsMenuOpen(false)}>
              <button onClick={() => shareScript(storedScript)}>شارك الرابط</button>
              <button
                onClick={() =>
                  navigator.clipboard.writeText(plainText(currentScript)).then(
                    () => toast('انتسخ السكريبت'),
                    () => toast('المتصفح ما سمح بالنسخ'),
                  )
                }
              >
                انسخ النص
              </button>
              <button onClick={() => savePdf([currentScript], false)}>نزّله PDF</button>
              {!TEAM_TOKEN && <button onClick={() => setShowHistory(true)}>النسخ السابقة</button>}
            </div>
          </>
        )}
      </header>
      <section className="strip">
        <div className="line" data-route />
        <Stations
          label="مرحلة السكريبت"
          value={stepIndex}
          disabled={isReadOnly}
          onPick={(index) => {
            if (index === stepIndex) return;
            applyChange({ status: STEPS[index][0] }, true);
            if (index === 4) toast('مبروك، السكريبت انتشر');
          }}
        />
      </section>
      <article className="sheet">
        <div className="page">
          <textarea
            className="title"
            rows={1}
            aria-label="العنوان"
            placeholder="عنوان السكريبت"
            readOnly={isReadOnly}
            value={currentScript.title || ''}
            onChange={(event) => applyChange({ title: event.target.value.replace(/\n/g, ' ') })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                textAreaRef.current.focus();
              }
            }}
          />
          <div className="times">
            {['shoot', 'due'].map(
              (field) =>
                (!isReadOnly || currentScript[field]) && (
                  <TimeField
                    key={field}
                    field={field}
                    value={currentScript[field]}
                    disabled={isReadOnly}
                    onChange={(changes) => applyChange(changes, true)}
                  />
                ),
            )}
          </div>
          {isReadOnly ? (
            <AttachmentList list={currentScript.att} />
          ) : (
            <AttachmentEditor
              list={currentScript.att}
              onChange={(attachments) => applyChange({ att: attachments }, true)}
            />
          )}
          <textarea
            ref={textAreaRef}
            className="text"
            aria-label="نص السكريبت"
            placeholder={isReadOnly ? 'لسا فاضي' : 'اكتب متل ما بتحكي، وبيتحفظ لحاله'}
            readOnly={isReadOnly}
            value={currentScript.body || ''}
            onChange={(event) => applyChange({ body: event.target.value })}
          />
          <p className="by">
            {parsed.words > 0 && `${parsed.words} كلمة، حوالي ${formatDuration(parsed.seconds)} كلام. `}
            {storedScript.by && `آخر تعديل من ${storedScript.by}، ${timeAgo(storedScript.updatedAt)}`}
          </p>
          {!isReadOnly && (
            <button className="btn bad erase" onClick={() => setIsDeleting(true)}>
              <Icon name="bin" />
              احذف السكريبت
            </button>
          )}
        </div>
      </article>
      {showHistory && (
        <History
          doc={id}
          onClose={() => setShowHistory(false)}
          onDone={() => {
            latestChanges.current = {};
            setUnsavedChanges({});
          }}
        />
      )}
      {isDeleting && (
        <Remove
          script={{ ...storedScript, ...latestChanges.current }}
          before={(value) => {
            deletedRef.current = value;
          }}
          onClose={() => setIsDeleting(false)}
        />
      )}
    </main>
  );
}

// Filming settings remembered on this device.
const readSetting = (name, fallback) => {
  try {
    return Number(localStorage.getItem('shoot-' + name)) || fallback;
  } catch {
    return fallback;
  }
};

// Filming mode: the text scrolls by itself while the person reads.
export function Shoot({ id }) {
  const script = useScripts().find((item) => item.id === id);
  const [isRunning, setIsRunning] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [speed, setSpeed] = useState(() => readSetting('speed', 5));
  const [fontSize, setFontSize] = useState(() => readSetting('size', 40));
  const [isFlipped, setIsFlipped] = useState(false);
  const textBox = useRef();
  const countRef = useRef();
  const parsed = useMemo(() => parseScript(script?.body), [script?.body]);
  useEffect(() => {
    try {
      localStorage.setItem('shoot-speed', speed);
      localStorage.setItem('shoot-size', fontSize);
    } catch {}
  }, [speed, fontSize]);
  useEffect(() => {
    document.title = 'وضع التصوير';
    const reportProgress = () => {
      const element = textBox.current;
      if (element)
        app.scene?.progress(element.scrollTop / Math.max(1, element.scrollHeight - element.clientHeight));
    };
    reportProgress();
    const element = textBox.current;
    element?.addEventListener('scroll', reportProgress, { passive: true });
    return () => element?.removeEventListener('scroll', reportProgress);
  }, [!!script]);
  useEffect(() => {
    if (!isRunning) return;
    let wakeLock;
    let isStopped = false;
    navigator.wakeLock?.request('screen').then(
      (lock) => {
        if (isStopped) {
          lock.release();
        } else {
          wakeLock = lock;
        }
      },
      () => {},
    );
    return () => {
      isStopped = true;
      wakeLock?.release();
    };
  }, [isRunning]);
  useEffect(() => {
    if (!countdown) return;
    if (countRef.current)
      gsap.fromTo(
        countRef.current,
        { scale: 1.7, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.35, ease: 'power3.out' },
      );
    const timer = setTimeout(() => {
      if (countdown === 1) setIsRunning(true);
      setCountdown(countdown - 1);
    }, 800);
    return () => clearTimeout(timer);
  }, [countdown]);
  useEffect(() => {
    if (!isRunning) return;
    const element = textBox.current;
    let position = element.scrollTop;
    const scrollStep = (_, elapsed) => {
      if (Math.abs(element.scrollTop - position) > 3) position = element.scrollTop;
      position += (((speed * 9 * Math.min(elapsed, 60)) / 1000) * fontSize) / 40;
      element.scrollTop = position;
      if (position >= element.scrollHeight - element.clientHeight) setIsRunning(false);
    };
    gsap.ticker.add(scrollStep);
    return () => gsap.ticker.remove(scrollStep);
  }, [isRunning, speed, fontSize]);
  const toggle = () => {
    if (isRunning || countdown) {
      setIsRunning(false);
      setCountdown(0);
    } else {
      const element = textBox.current;
      if (element.scrollTop >= element.scrollHeight - element.clientHeight - 2) element.scrollTop = 0;
      setCountdown(3);
    }
  };
  useEffect(() => {
    const handleKey = (event) => {
      if (event.target.matches('input,button,a')) {
        if (event.key !== 'Escape') return;
      }
      if (event.key === ' ') {
        event.preventDefault();
        toggle();
      }
      if (event.key === 'Escape') app.go(link.script(id));
    };
    addEventListener('keydown', handleKey);
    return () => removeEventListener('keydown', handleKey);
  });
  return (
    <main className={'shoot' + (isRunning ? ' run' : '')}>
      <div className="sheet read" ref={textBox} onClick={toggle} style={{ fontSize }}>
        <div className={isFlipped ? 'flip' : ''}>
          {parsed.words ? (
            parsed.parts.map((part, index) => (
              <section key={index}>
                {part.name && <h2>{part.name}</h2>}
                <p>{part.text.trim()}</p>
              </section>
            ))
          ) : (
            <p>هالسكريبت لسا فاضي</p>
          )}
        </div>
      </div>
      {countdown > 0 && (
        <b className="count" ref={countRef} aria-live="assertive">
          {countdown}
        </b>
      )}
      <div className="ctl rise">
        <a className="ic" href={link.script(id)} aria-label="رجوع للسكريبت">
          <Icon name="close" />
        </a>
        <button className="cta" disabled={!parsed.words} onClick={toggle}>
          <Icon name={isRunning || countdown ? 'pause' : 'play'} />
          {isRunning || countdown ? 'وقّف' : 'ابدأ'}
        </button>
        <label>
          السرعة
          <input
            type="range"
            min="1"
            max="12"
            value={speed}
            onChange={(event) => setSpeed(+event.target.value)}
          />
        </label>
        <label>
          الخط
          <input
            type="range"
            min="24"
            max="84"
            value={fontSize}
            onChange={(event) => setFontSize(+event.target.value)}
          />
        </label>
        <button
          className="ic"
          aria-pressed={isFlipped}
          aria-label="اعكس النص للمراية"
          onClick={() => setIsFlipped(!isFlipped)}
        >
          <Icon name="flip" />
        </button>
      </div>
      <div className="rail" data-route />
    </main>
  );
}

const ACTION_NAMES = { new: 'ضاف', edit: 'عدّل', delete: 'حذف', restore: 'رجّع' };

// The log, or the earlier versions of one script.
function History({ doc: docId, onClose, onDone }) {
  const [versions, setVersions] = useState(null);
  const [openVersion, setOpenVersion] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSure, setIsSure] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const loadVersions = (before) =>
    store.api(`history?${docId ? 'doc=' + docId : ''}${before ? '&before=' + before : ''}`).then(
      (result) => {
        setVersions((current) => (before ? [...current, ...result.versions] : result.versions));
        setHasMore(result.versions.length === 60);
      },
      () => {
        setVersions((current) => current || []);
        toast('السجل بدو اتصال بالنت');
      },
    );
  useEffect(() => {
    loadVersions();
  }, []);
  const showVersion = (version) =>
    store.api('version?id=' + version.id).then(
      (result) => {
        setIsSure(false);
        setOpenVersion(result);
      },
      () => toast('السجل بدو اتصال بالنت'),
    );
  async function restoreVersion() {
    setIsBusy(true);
    try {
      const restored = { ...openVersion.data, updatedAt: Date.now() };
      delete restored.by;
      await scriptDocs.doc(openVersion.doc).set(restored, true);
      await store.sync();
      toast('رجعت النسخة');
      onDone?.();
      setOpenVersion(null);
      if (docId) {
        onClose();
      } else {
        loadVersions();
      }
    } catch {
      toast('ما رجعت، تأكد من النت');
    }
    setIsBusy(false);
  }
  async function rewindAll() {
    if (!isSure) return setIsSure(true);
    setIsBusy(true);
    try {
      const result = await store.api('rewind', { before: openVersion.id });
      await store.sync();
      toast(result.changed ? 'رجع ' + countText(result.changed) : 'كل شي متل ما كان');
      setOpenVersion(null);
      loadVersions();
    } catch {
      toast('ما رجعت، تأكد من النت');
    }
    setIsBusy(false);
  }
  const body = !versions ? (
    <p className="none">عم حمّل السجل</p>
  ) : !versions.length ? (
    <p className="none">ما في تعديلات بآخر 24 ساعة</p>
  ) : (
    <ul className="log">
      {versions.map((version) => (
        <li key={version.id}>
          <button onClick={() => showVersion(version)}>
            <i data-act={version.act} aria-hidden="true" />
            <span>
              <b>
                {version.name} {ACTION_NAMES[version.act]} «{version.title || 'بدون عنوان'}»
              </b>
              <small>{timeAgo(version.at)}</small>
            </span>
          </button>
        </li>
      ))}
      {hasMore && (
        <li>
          <button onClick={() => loadVersions(versions.at(-1).id)}>اعرض أقدم</button>
        </li>
      )}
    </ul>
  );
  return (
    <>
      <Dialog label={docId ? 'النسخ السابقة' : 'السجل'} onClose={onClose}>
        <p>كل شغلة بتضل هون 24 ساعة</p>
        {body}
      </Dialog>
      {openVersion && (
        <Dialog wide label={openVersion.data.title || 'بدون عنوان'} onClose={() => setOpenVersion(null)}>
          <p>
            {openVersion.name} {ACTION_NAMES[openVersion.act]}، {timeAgo(openVersion.upd)}
          </p>
          <Diff older={openVersion.prev} newer={openVersion.data} />
          <div className="acts">
            <button className="cta" disabled={isBusy} onClick={restoreVersion}>
              رجّع هالنسخة
            </button>
            {!docId && (
              <button className="btn" disabled={isBusy} onClick={rewindAll}>
                {isSure ? 'متأكد؟ بترجع كل السكريبتات' : 'رجّع الكل لقبل هالتعديل'}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

// Compares two versions line by line and marks what was added or removed.
function Diff({ older, newer }) {
  const toLines = (script) =>
    script
      ? [
          script.title || 'بدون عنوان',
          'المرحلة: ' + STEPS[stepIndexOf(script)][1],
          ...['type', 'owner', 'shoot', 'due']
            .filter((field) => script[field])
            .map(
              (field) =>
                ({ type: 'النوع: ', owner: 'المسؤول: ', shoot: 'وقت التصوير: ', due: 'وقت النزول: ' })[
                  field
                ] + (TIMES[field] ? describeTime(script, field)?.full || script[field] : script[field]),
            ),
          ...(script.att || []).map((attachment) => 'مرفق: ' + (attachment.u || attachment.name)),
          ...(script.body || '').split('\n'),
        ]
      : [];
  const rows = useMemo(() => {
    const oldLines = older ? toLines(older) : toLines(newer);
    const newLines = toLines(newer);
    const oldCount = oldLines.length;
    const newCount = newLines.length;
    if (oldCount * newCount > 4e6) return newLines.map((line) => ['', line]);
    const lengths = Array.from({ length: oldCount + 1 }, () => new Uint16Array(newCount + 1));
    for (let oldIndex = oldCount - 1; oldIndex >= 0; oldIndex--)
      for (let newIndex = newCount - 1; newIndex >= 0; newIndex--)
        lengths[oldIndex][newIndex] =
          oldLines[oldIndex] === newLines[newIndex]
            ? lengths[oldIndex + 1][newIndex + 1] + 1
            : Math.max(lengths[oldIndex + 1][newIndex], lengths[oldIndex][newIndex + 1]);
    const result = [];
    let oldIndex = 0;
    let newIndex = 0;
    while (oldIndex < oldCount || newIndex < newCount) {
      if (oldIndex < oldCount && newIndex < newCount && oldLines[oldIndex] === newLines[newIndex]) {
        result.push(['', oldLines[oldIndex++]]);
        newIndex++;
      } else if (
        oldIndex < oldCount &&
        (newIndex >= newCount || lengths[oldIndex + 1][newIndex] >= lengths[oldIndex][newIndex + 1])
      )
        result.push(['rem', oldLines[oldIndex++]]);
      else result.push(['add', newLines[newIndex++]]);
    }
    return result;
  }, [older, newer]);
  return (
    <div className="diff">
      {rows.map(([change, line], index) => (
        <p key={index} className={change}>
          {change && <span className="sr">{change === 'add' ? 'انضاف: ' : 'انحذف: '}</span>}
          {line || '\u00a0'}
        </p>
      ))}
    </div>
  );
}

// The team page: make a link for a person and choose what they may do.
export function Team() {
  const [members, setMembers] = useState(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState('view');
  const [newMember, setNewMember] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const loadMembers = () =>
    store.api('shares').then(
      (result) => setMembers(result.shares),
      () => setMembers((current) => current || []),
    );
  useEffect(() => {
    loadMembers();
  }, []);
  const linkFor = (token) => location.origin + '/t/' + token;
  const sendLink = (member) =>
    share(
      {
        title: 'سكريبتات TechRoute',
        text: `أهلاً ${member.name}، هاد رابطك لسكريبتات TechRoute`,
        url: linkFor(member.token),
      },
      'انتسخ الرابط',
    );
  async function createLink(event) {
    event.preventDefault();
    setIsBusy(true);
    try {
      const member = await store.api('share', { name, role });
      setNewMember(member);
      setName('');
      setRole('view');
      loadMembers();
    } catch {
      toast('ما انعمل الرابط، تأكد من النت');
    }
    setIsBusy(false);
  }
  async function changeRole(member, role) {
    setMembers((current) => current.map((item) => (item.id === member.id ? { ...item, role } : item)));
    try {
      await store.api('role', { id: member.id, role });
      toast(role === 'edit' ? `${member.name} صار يقدر يعدّل` : `${member.name} صار يقرأ بس`);
    } catch {
      toast('ما تغيّرت، تأكد من النت');
      loadMembers();
    }
  }
  return (
    <main className="team">
      <header className="bar rise">
        <a className="ic" href={link.home} aria-label="رجوع">
          <Icon name="back" />
        </a>
        <h1>شارك مع فريقك</h1>
      </header>
      <div className="cols">
        <form className="add rise" onSubmit={createLink}>
          <label>
            اسم الشخص
            <input
              required
              maxLength={40}
              placeholder="مثلاً أحمد"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <RolePicker name="new" value={role} onChange={setRole} />
          <button className="cta" disabled={isBusy}>
            اعمل رابط
          </button>
        </form>
        {newMember && (
          <QrCard member={newMember} url={linkFor(newMember.token)} send={() => sendLink(newMember)} />
        )}
        {members?.length > 0 && (
          <section className="rise">
            <h2>معهم التطبيق</h2>
            <ul className="people">
              {members.map((member) => (
                <li key={member.id}>
                  <span>
                    <b>{member.name}</b>
                    <small>{member.seen ? 'آخر دخول ' + timeAgo(member.seen) : 'لسا ما فتحه'}</small>
                  </span>
                  <RolePicker
                    name={member.id}
                    value={member.role}
                    onChange={(newRole) => changeRole(member, newRole)}
                  />
                  <div className="two">
                    <button className="btn" onClick={() => setNewMember(member)}>
                      الرابط
                    </button>
                    <button className="btn bad" onClick={() => setMemberToRemove(member)}>
                      احذفه
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {memberToRemove && (
        <Dialog label={`تحذف ${memberToRemove.name}؟`} onClose={() => setMemberToRemove(null)}>
          <p>ما بيعود يقدر يدخل من هالرابط، وشغله بيضل محفوظ</p>
          <div className="acts">
            <button
              className="btn bad"
              onClick={async () => {
                try {
                  await store.api('unshare', { id: memberToRemove.id });
                  if (newMember?.id === memberToRemove.id) setNewMember(null);
                  setMemberToRemove(null);
                  loadMembers();
                  toast('انحذف، ورابطه ما عاد يشتغل');
                } catch {
                  toast('ما انحذف، تأكد من النت');
                }
              }}
            >
              احذفه
            </button>
            <button className="btn" onClick={() => setMemberToRemove(null)}>
              خلّيه
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}

// View only, or view and edit.
function RolePicker({ name, value, onChange }) {
  return (
    <div className="allow" role="radiogroup" aria-label="شو مسموح إله">
      {[
        ['view', 'بيشوف بس'],
        ['edit', 'بيشوف ويعدّل'],
      ].map(([roleKey, roleName]) => (
        <label key={roleKey}>
          <input
            type="radio"
            name={'allow-' + name}
            checked={value === roleKey}
            onChange={() => onChange(roleKey)}
          />
          <span>{roleName}</span>
        </label>
      ))}
    </div>
  );
}

// A member's link as a code to scan.
function QrCard({ member, url, send }) {
  const svg = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return code.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
  }, [url]);
  return (
    <div className="qr">
      <div dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label={'كود رابط ' + member.name} />
      <div>
        <b>رابط {member.name}</b>
        <p>خلّيه يصوّر الكود، أو ابعتله الرابط</p>
        <button className="btn" onClick={send}>
          <Icon name="send" />
          ابعت الرابط
        </button>
      </div>
    </div>
  );
}

// Changes the admin password. Only derived keys leave the device.
function Password({ onClose }) {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [errorText, setErrorText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  async function changePassword(event) {
    event.preventDefault();
    setIsBusy(true);
    setErrorText('');
    try {
      const { salt } = await store.api('me');
      const newSalt = store.salt();
      const [oldKey, newKey] = await Promise.all([
        store.derive(oldPassword, salt),
        store.derive(newPassword, newSalt),
      ]);
      await store.api('password', { old: oldKey, key: newKey, salt: newSalt });
      toast('تغيّرت كلمة المرور');
      onClose();
    } catch (error) {
      setErrorText(
        error.code === 'password'
          ? 'كلمة المرور الحالية غلط'
          : error.code === 'wait'
            ? 'محاولات كتير، جرّب بعد ربع ساعة'
            : 'ما في اتصال، جرّب مرة تانية',
      );
      setIsBusy(false);
    }
  }
  return (
    <Dialog label="غيّر كلمة المرور" onClose={onClose}>
      <form className="pw" onSubmit={changePassword}>
        <label>
          الحالية
          <input
            type="password"
            required
            autoComplete="current-password"
            value={oldPassword}
            onChange={(event) => setOldPassword(event.target.value)}
          />
        </label>
        <label>
          الجديدة
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </label>
        {errorText && (
          <p className="err" role="alert">
            {errorText}
          </p>
        )}
        <button className="cta" disabled={isBusy}>
          {isBusy ? 'لحظة' : 'غيّرها'}
        </button>
      </form>
    </Dialog>
  );
}
