import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import qrcode from 'qrcode-generator';
import logo from './logo.svg?raw';
import { app, store, TEAM, DRAFT, link, STEPS, stepOf, useScripts, useTick, ready, col, canEdit, newId, parse, time, ago, when, TIMES, toUrl, attName, attHref, openFile, upload, BIG, useBell, bellOn, bellOff, toast, share, plain, shareScript, scripts, install, useInstall, savePdf } from './lib.js';

const I = {
  back: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4', team: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 19c.5-3.500 3-5 6-5s5.500 1.500 6 5M16 5.500a3 3 0 0 1 0 5M18 14.500c1.700.8 2.700 2.300 3 4.500',
  edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.500-5.500L12 7.500M14 10a4 4 0 0 0-6-.5l-3 3A4 4 0 0 0 10.500 18l1.500-1.500', clip: 'M19 11l-7.500 7.500a4.500 4.500 0 0 1-6.500-6.500L12.500 4.500a3 3 0 0 1 4.500 4.500L9.500 16.500a1.500 1.500 0 0 1-2-2L14 8', bulb: 'M9 17.500h6M10 21h4M9 17.500c0-2.500-3-3.500-3-7.500a6 6 0 0 1 12 0c0 4-3 5-3 7.500',
  bell: 'M6 17h12l-1.500-2.500V11a4.500 4.500 0 0 0-9 0v3.500zM10.500 20h3', cam: 'M4 8h11v9H4zM15 11l5-3v9l-5-3',
  menu: 'M4 7h16M4 12h16M4 17h16', down: 'M7 10l5 5 5-5', log: 'M12 7v5l3.500 2M12 4a8 8 0 1 1-7.500 5.200M4 4.500v5h5', file: 'M7 3h7l4 4v14H7zM14 3v4h4M12.500 11v6M10 14.500l2.500 2.500 2.500-2.500', key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12l8-8M16 7l3 3', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', app: 'M7 3h10v18H7zM12 7v6M9.500 11l2.500 2.500 2.500-2.500',
  copy: 'M9 9h10v11H9zM5 15V4h10', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', send: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', more: 'M12 5.500v.01M12 12v.01M12 18.500v.01', flip: 'M12 4v16M9 8l-5 4 5 4zM15 8l5 4-5 4z', check: 'M5 12.500l4.500 4.500L19 7.500', close: 'M6 6l12 12M18 6L6 18',
};
const Icon = ({ n }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={I[n]} /></svg>;
const Logo = () => <span className="logo" data-logo dangerouslySetInnerHTML={{ __html: logo }} />;
const stats = n => n === 0 ? 'ولا سكريبت' : n === 1 ? 'سكريبت واحد' : n === 2 ? 'سكريبتين' : n < 11 ? n + ' سكريبتات' : n + ' سكريبت';

function Dialog({ onClose, label, children, wide, sheet }) {
  const r = useRef();
  useEffect(() => { r.current.showModal(); }, []);
  return <dialog ref={r} className={wide ? 'wide' : sheet ? 'bot' : ''} aria-label={label} onClose={onClose} onClick={e => { if (e.target === r.current) r.current.close(); }}><div className="dlg">
    <header><h2>{label}</h2><button className="ic" aria-label="إغلاق" onClick={() => r.current.close()}><Icon n="close" /></button></header>{children}</div></dialog>;
}
// The five stations. The 3D route draws the line and rings behind these real buttons.
function Stations({ value, onPick, counts, disabled, label }) {
  return <div className="stops" role="radiogroup" aria-label={label}>{STEPS.map(([k, n], i) =>
    <button key={k} role="radio" aria-checked={value === i} disabled={disabled} onClick={() => onPick(i)}><i aria-hidden="true" /><span>{n}</span>{counts && <b>{counts[i]}</b>}</button>)}</div>;
}
function Net() {
  useTick(); const w = store.waiting();
  return store.online ? null : <p className="net" role="status">{w ? 'ما في اتصال، شغلك محفوظ عالجهاز وبيوصل للفريق لما يرجع النت' : 'ما في اتصال، عم تشوف آخر نسخة محفوظة'}</p>;
}

export function Home() {
  const all = useScripts(); useTick();
  const [sel, setSel] = useState(-1), [q, setQ] = useState(''), [tip, setTip] = useState(null), [open, setOpen] = useState(''), hero = useRef();
  const counts = STEPS.map((_, i) => all.filter(s => stepOf(s) === i).length);
  const list = all.filter(s => (sel < 0 || stepOf(s) === sel) && (!q.trim() || [s.title, s.body].join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  useEffect(() => { app.scene?.select(sel); }, [sel]);
  useEffect(() => { document.title = 'سكريبتات TechRoute'; }, []);
  const near = e => app.scene?.near(e.clientX, e.clientY);
  const pick = i => setSel(s => s === i ? -1 : i);
  return <main className="home">
    <header className="bar rise"><Logo />{TEAM && <span className="me">{store.team?.name}</span>}<button className="btn" aria-haspopup="dialog" onClick={() => setOpen('menu')}><Icon n="menu" />القائمة</button></header>
    <section className="hero" ref={hero} data-route
      onPointerMove={e => { if (e.pointerType !== 'mouse') return; const b = near(e); setTip(b && !e.target.closest('button') ? { x: b.sx, y: b.sy, t: scripts().find(s => s.id === b.id)?.title || 'بدون عنوان' } : null); }} onPointerLeave={() => setTip(null)}
      onClick={e => { if (e.target.closest('button')) return; const b = near(e); if (b) app.go(link.script(b.id)); }} style={{ cursor: tip ? 'pointer' : '' }}>
      <h1 className="rise">{all.length ? 'وين وصلت سكريبتاتنا' : 'ابدأ بأول سكريبت'}</h1>
      <Stations label="فرز حسب المرحلة" value={sel} onPick={pick} counts={counts} />
    </section>
    {tip && <span className="tip" style={{ left: tip.x, top: tip.y }}>{tip.t}</span>}
    <div className="body">
      <Net /><Install /><Nudge onOpen={() => setOpen('bell')} />
      <div className="tools rise">
        <label className="find"><Icon n="find" /><input type="search" placeholder="دوّر" aria-label="دوّر بالعنوان أو النص" value={q} onChange={e => setQ(e.target.value)} /></label>
        {canEdit() && <button className="cta" onClick={() => setOpen('new')}><Icon n="plus" />سكريبت جديد</button>}
        {canEdit() && <button className="btn" onClick={() => setOpen('idea')}><Icon n="bulb" />فكرة جديدة</button>}
      </div>
      <p className="sum rise">{sel < 0 ? stats(list.length) : `${stats(list.length)} بحالة «${STEPS[sel][1]}»`}{sel >= 0 && <button onClick={() => setSel(-1)}>اعرض الكل</button>}</p>
      <ul className="list rise">{list.map(s => <Row key={s.id} s={s} />)}</ul>
      {!list.length && <p className="none rise">{!ready() ? 'عم حمّل السكريبتات' : q || sel >= 0 ? 'ما في شي هون، جرّب كلمة أو حالة تانية' : canEdit() ? 'اكبس «سكريبت جديد» واكتب أول واحد' : 'لسا ما في سكريبتات، بتظهر هون أول ما الفريق يكتبها'}</p>}
    </div>
    {open === 'new' && <New onClose={() => setOpen('')} />}
    {open === 'idea' && <New idea onClose={() => setOpen('')} />}
    {open === 'menu' && <Menu pick={setOpen} onClose={() => setOpen(o => o === 'menu' ? '' : o)} />}
    {open === 'bell' && <Bell onClose={() => setOpen('')} />}
    {open === 'log' && <History onClose={() => setOpen('')} />}
    {open === 'pw' && <Password onClose={() => setOpen('')} />}
  </main>;
}
function Row({ s }) {
  const st = stepOf(s), first = useMemo(() => parse(s.body).parts.find(x => x.text.trim())?.text.trim().split('\n')[0], [s.body]), [move, setMove] = useState(false), [del, setDel] = useState(false), at = ['shoot', 'due'].map(k => [k, when(s, k)]).filter(([k, w]) => w && !(k === 'shoot' && w.done));
  return <li className="row"><a href={link.script(s.id)}><b>{s.title || 'بدون عنوان'}</b>{(first || !s.att?.length) && <small>{first || 'لسا فاضي'}</small>}<time>{s.by ? s.by + '، ' : ''}{ago(s.updatedAt)}</time>{at.map(([k, w]) => <span key={k} className={'when' + (w.late ? ' late' : '')}><Icon n={k === 'due' ? 'send' : 'cam'} />{w.text}</span>)}</a>
    <Atts list={s.att} />
    <div className="do">{canEdit() ? <button className="state" data-st={st} aria-label={`الحالة ${STEPS[st][1]}، غيّرها`} onClick={() => setMove(true)}><i aria-hidden="true" />{STEPS[st][1]}<Icon n="down" /></button> : <span className="state" data-st={st}><i aria-hidden="true" />{STEPS[st][1]}</span>}
    <button className="state" onClick={() => shareScript(s)}><Icon n="link" />شارك</button>{canEdit() && <><a className="state" href={link.script(s.id)}><Icon n="edit" />عدّل</a><button className="state bad" onClick={() => setDel(true)}><Icon n="bin" />احذف</button></>}</div>
    {del && <Remove s={s} onClose={() => setDel(false)} />}
    {move && <Dialog label="وين صار هالسكريبت؟" onClose={() => setMove(false)}><p>{s.title || 'بدون عنوان'}</p><div className="states">{STEPS.map(([k, n], i) => <button key={k} className="state" data-st={i} aria-pressed={i === st} onClick={async () => { setMove(false); if (i !== st) { try { await col.doc(s.id).update({ status: k, updatedAt: Date.now() }); toast(`صار «${n}»`); } catch { toast('ما تغيّرت، تأكد من النت'); } } }}><i aria-hidden="true" />{n}{i === st && <Icon n="check" />}</button>)}</div></Dialog>}</li>;
}
function Remove({ s, onClose, before }) {
  async function go() {
    const keep = { ...s }; delete keep.id; before?.(true);
    try { await col.doc(s.id).delete(); try { localStorage.removeItem(DRAFT + s.id); } catch {} } catch { before?.(false); return toast('ما انحذف، تأكد من النت'); }
    onClose(); if (before) app.go(link.home); toast('انحذف السكريبت', 'تراجع', () => col.doc(s.id).set(keep, true));
  }
  return <Dialog label="تحذف هالسكريبت؟" onClose={onClose}><p>«{s.title || 'بدون عنوان'}» بيختفي من عند كل الفريق، والأدمن بيقدر يرجّعه من السجل خلال 24 ساعة</p><div className="acts"><button className="btn bad" onClick={go}>احذف</button><button className="btn" onClick={onClose}>خلّيه</button></div></Dialog>;
}
const When = ({ k, value, onChange, disabled }) => <label className="at"><Icon n={k === 'due' ? 'send' : 'cam'} /><span>{TIMES[k]}</span><input type="datetime-local" disabled={disabled} value={value || ''} onChange={e => onChange({ [k]: e.target.value })} />{value && !disabled && <button type="button" className="ic" aria-label={'شيل ' + TIMES[k]} onClick={e => { e.preventDefault(); onChange({ [k]: '' }); }}><Icon n="close" /></button>}</label>;
// Links and files on an idea or a script.
function Atts({ list, onRemove }) {
  const [pic, setPic] = useState(null); if (!list?.length) return null;
  return <div className="atts">{list.map((a, i) => <span key={i} className="att">{a.u ? <a href={attHref(a)} target="_blank" rel="noopener noreferrer" title={a.u}><Icon n="link" /><span>{attName(a)}</span></a>
    : <button type="button" title={a.name} onClick={() => /^image\/(png|jpeg|webp|gif|avif)$/.test(a.type) ? setPic(a) : openFile(a)}><Icon n="clip" /><span>{a.name}</span></button>}
    {onRemove && <button type="button" className="x" aria-label={'شيل ' + attName(a)} onClick={() => onRemove(i)}><Icon n="close" /></button>}</span>)}
    {pic && createPortal(<Dialog label={pic.name} wide onClose={() => setPic(null)}><img className="pic" src={attHref(pic)} alt={pic.name} /><div className="acts"><button className="btn" onClick={() => openFile(pic)}>افتحها لحالها</button></div></Dialog>, document.body)}</div>;
}
function Attach({ list = [], onChange, pend }) {
  const [t, setT] = useState(''), [up, setUp] = useState(''), pick = useRef(), now = useRef(list); now.current = list;
  const type = x => { setT(x); if (pend) pend.current = x; }, add = a => { now.current = [...now.current, a]; onChange(now.current); };
  function link() { if (!t.trim()) return; const u = toUrl(t); if (!u) return toast('الرابط مو مكتوب صح'); add({ u }); type(''); }
  async function files(e) {
    const l = [...e.target.files]; e.target.value = '';
    for (const f of l) {
      if (f.size > BIG) { toast('الملف أكبر من 25 ميغا، ارفعه عالدرايف والصق رابطه'); continue; }
      if (!f.size) { toast('الملف فاضي'); continue; }
      setUp('0%'); try { add(await upload(f, n => setUp(n + '%'))); } catch (x) { toast(x.message === 'full' ? 'امتلت مساحة الملفات، استخدم رابط' : 'ما انرفع الملف، تأكد من النت'); }
    }
    setUp('');
  }
  return <div className="attach">
    <Atts list={list} onRemove={i => onChange(list.filter((_, k) => k !== i))} />
    <div className="put"><input type="text" inputMode="url" dir="auto" aria-label="رابط" placeholder="الصق رابط" value={t} onChange={e => type(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); link(); } }} />
      {t.trim() ? <button type="button" onClick={link}><Icon n="plus" />حطه</button> : <button type="button" disabled={!!up} onClick={() => pick.current.click()}><Icon n="clip" />{up ? 'عم يترفع ' + up : 'أرفق ملف'}</button>}
      <input ref={pick} type="file" multiple hidden onChange={files} /></div>
  </div>;
}
// What is typed here survives closing the card by mistake.
function New({ idea, onClose }) {
  const key = DRAFT + (idea ? 'new-idea' : 'new'), [d, setD] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }), [busy, setBusy] = useState(false), pend = useRef(''), cur = useRef(d);
  const put = x => { cur.current = { ...cur.current, ...x }; setD(cur.current); try { localStorage.setItem(key, JSON.stringify(cur.current)); } catch {} };
  async function add(e) {
    e.preventDefault(); if (busy) return; const att = [...(d.att || [])], p = pend.current.trim();
    if (p) { const u = toUrl(p); if (!u) return toast('الرابط مو مكتوب صح'); att.push({ u }); }
    let title = (d.title || '').trim(); const body = d.body || ''; if (!title && !body.trim() && !att.length) return toast(idea ? 'اكتب الفكرة أو حط رابط أو ملف' : 'اكتب شي أول');
    if (idea && !title) title = body.trim().split('\n')[0].slice(0, 80) || attName(att[0]);
    setBusy(true); const now = Date.now();
    try { await col.doc(newId()).set({ title, body, due: d.due || '', shoot: d.shoot || '', att, status: idea ? 'idea' : 'draft', createdAt: now, updatedAt: now }); } catch { setBusy(false); return toast('ما انحفظ، تأكد من النت'); }
    try { localStorage.removeItem(key); } catch {} onClose(); toast(idea ? 'انضافت الفكرة' : 'انضاف السكريبت');
  }
  return <Dialog label={idea ? 'فكرة جديدة' : 'سكريبت جديد'} onClose={onClose} wide><form className="card" onSubmit={add}>
    <input aria-label="العنوان" placeholder={idea ? 'شو الفكرة؟' : 'العنوان'} maxLength={200} autoFocus value={d.title || ''} onChange={e => put({ title: e.target.value })} />
    <textarea aria-label={idea ? 'ملاحظات' : 'نص السكريبت'} placeholder={idea ? 'ملاحظات، إذا بدك' : 'اكتب السكريبت هون'} rows={idea ? 4 : 5} value={d.body || ''} onChange={e => put({ body: e.target.value })} />
    {idea ? <Attach list={d.att} onChange={att => put({ att })} pend={pend} /> : <><When k="shoot" value={d.shoot} onChange={put} /><When k="due" value={d.due} onChange={put} /></>}
    <button className="cta" disabled={busy}><Icon n="plus" />{idea ? 'أضف الفكرة' : 'أضف السكريبت'}</button></form></Dialog>;
}
function Menu({ pick, onClose }) {
  const [last, setLast] = useState(null), [busy, setBusy] = useState(false), [going, setGoing] = useState(false), st = useInstall(), bell = useBell(), n = scripts().length;
  useEffect(() => { if (!TEAM) store.api('history').then(r => setLast(r.versions[0]), () => {}); }, []);
  const Item = ({ i, t, h, ...x }) => <button {...x}><Icon n={i} /><span><b>{t}</b>{h && <small>{h}</small>}</span></button>;
  return <Dialog label="القائمة" onClose={onClose} sheet><nav className="nav">
    {!TEAM && <Item i="team" t="شارك مع الفريق" h="مين بيشوف ومين بيعدّل" onClick={() => { onClose(); app.go(link.team); }} />}
    {!TEAM && <Item i="log" t="السجل" h={last ? `آخر شي: ${last.name} ${ACT[last.act]} «${last.title || 'بدون عنوان'}» ${ago(last.at)}` : 'مين عدّل وشو تغيّر'} onClick={() => pick('log')} />}
    <Item i="bell" t="التذكيرات" h={{ on: 'شغالة عهالجهاز', off: 'إشعار قبل التصوير والنزول' }[bell] || 'مو مفعّلة عهالجهاز'} onClick={() => pick('bell')} />
    <Item i="file" t={busy ? 'عم جهّز الملف' : 'نزّل السكريبتات PDF'} h={n ? stats(n) + ' بملف واحد' : 'لسا ما في سكريبتات'} disabled={busy || !n} onClick={async () => { setBusy(true); await savePdf([...scripts()].sort((a, b) => stepOf(a) - stepOf(b)), true); setBusy(false); onClose(); }} />
    {st === 'ready' && <Item i="app" t="نزّل التطبيق" h="بيصير أيقونة على جهازك" onClick={() => { install(); onClose(); }} />}
    {!TEAM && <Item i="key" t="غيّر كلمة المرور" onClick={() => pick('pw')} />}
    {!TEAM && <Item i="out" t={going ? 'عم نطلّعك' : 'تسجيل خروج'} disabled={going} onClick={async () => { setGoing(true); await signOut(); setGoing(false); }} />}</nav></Dialog>;
}
async function signOut() { if (store.waiting() && !confirm('في شغل لسا ما وصل للسيرفر وبيضيع إذا طلعت، تطلع؟')) return; try { await store.api('logout', {}); } catch (e) { if (e.code !== 'signin') return toast('ما في اتصال'); } await store.wipe(); store.onsignin('signin'); }
// Reminders for shooting and publishing times, switched on per device.
function Bell({ onClose }) {
  const st = useBell(), [busy, setBusy] = useState(false);
  const act = f => async () => { setBusy(true); try { await f(); } catch (e) { toast(e.code === 'push' ? 'تفعّلت، بس إشعار التجربة ما وصل' : 'ما زبطت، تأكد من النت وجرّب مرة تانية'); } setBusy(false); };
  return <Dialog label="التذكيرات" onClose={onClose}>
    <p>بيوصلك إشعار عهالجهاز حتى لو التطبيق مسكّر</p>
    <ul className="how when3"><li>قبل بيوم، الساعة 6 المسا</li><li>بنفس اليوم، الساعة 9 الصبح</li><li>لما يصير الوقت</li></ul>
    {st === 'on' ? <div className="acts"><button className="btn" disabled={busy} onClick={act(bellOn)}>ابعت إشعار تجربة</button><button className="btn bad" disabled={busy} onClick={act(bellOff)}>وقّفها</button></div>
      : st === 'off' ? <button className="cta" disabled={busy} onClick={act(bellOn)}><Icon n="bell" />{busy ? 'لحظة' : 'فعّل التذكيرات'}</button>
      : <p className="err" role="status">{{ denied: 'الإشعارات مقفولة لهالتطبيق، افتح إعدادات الإشعارات بالموبايل أو المتصفح واسمحله، وارجع لهون', install: 'عالآيفون لازم تنزّل التطبيق أول: زر المشاركة بـSafari، بعدها «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة' }[st] || 'هالمتصفح ما بيدعم الإشعارات، افتح التطبيق من Chrome'}</p>}
  </Dialog>;
}
function Nudge({ onOpen }) {
  const st = useBell(), all = useScripts(), [hide, setHide] = useState(() => { try { return localStorage.getItem('no-bell') === '1'; } catch { return false; } });
  if (hide || !['off', 'install'].includes(st) || !all.some(s => ['shoot', 'due'].some(k => new Date(s[k] || 0) > Date.now()))) return null;
  return <div className="inst"><Icon n="bell" /><span><b>فعّل التذكيرات</b><small>إشعار قبل التصوير والنزول</small></span><button className="cta" onClick={onOpen}>فعّل</button>
    <button className="ic" aria-label="إخفاء" onClick={() => { setHide(true); try { localStorage.setItem('no-bell', '1'); } catch {} }}><Icon n="close" /></button></div>;
}
// Installing: the browser's own prompt where there is one, otherwise the two taps it takes by hand.
function Install() {
  const st = useInstall(), [how, setHow] = useState(false), [hide, setHide] = useState(() => { try { return localStorage.getItem('no-install') === '1'; } catch { return false; } });
  if (st === 'done' || hide) return null;
  const go = async () => { if (!await install()) setHow(true); }, ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), phone = ios || /Android/.test(navigator.userAgent);
  return <div className="inst rise"><img src="/icon-192.png" alt="" width="46" height="46" /><span><b>نزّل التطبيق</b><small>{phone ? 'بيصير أيقونة على موبايلك' : 'بيصير أيقونة على جهازك'}</small></span><button className="cta" onClick={go}>نزّل</button>
    <button className="ic" aria-label="إخفاء" onClick={() => { setHide(true); try { localStorage.setItem('no-install', '1'); } catch {} }}><Icon n="close" /></button>
    {how && <Dialog label="نزّل التطبيق" onClose={() => setHow(false)}><ol className="how">{(ios ? ['افتح هالصفحة بمتصفح Safari', 'اكبس زر المشاركة، المربع اللي طالع منه سهم', 'اختار «إضافة إلى الشاشة الرئيسية» واكبس «إضافة»'] : phone ? ['افتح هالصفحة بمتصفح Chrome', 'اكبس النقاط التلاتة فوق', 'اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»'] : ['افتح هالصفحة بمتصفح Chrome أو Edge', 'اكبس أيقونة التثبيت بآخر شريط العنوان', 'اكبس «تثبيت»']).map(t => <li key={t}>{t}</li>)}</ol><p>إذا فتحت الرابط من جوا واتساب أو انستغرام، انسخه وافتحه بالمتصفح</p></Dialog>}</div>;
}

export function Script({ id }) {
  const all = useScripts(), s = all.find(x => x.id === id); useTick();
  const [d, setD] = useState(() => { let x = {}; try { x = JSON.parse(localStorage.getItem(DRAFT + id)) || {}; } catch {} return x; });   // what was typed and not yet stored
  const [menu, setMenu] = useState(false), [hist, setHist] = useState(false), [del, setDel] = useState(false), ta = useRef(), box = useRef(), dirty = useRef(d), tm = useRef(), gone = useRef(false);
  const ro = !canEdit(), v = { ...s, ...d }, p = useMemo(() => parse(v.body), [v.body]);
  async function flush() {
    clearTimeout(tm.current); const x = dirty.current; if (!Object.keys(x).length || gone.current || !scripts().some(k => k.id === id)) return;
    try { await col.doc(id).update({ ...x, updatedAt: Date.now() }); } catch { return; }
    if (dirty.current === x) { dirty.current = {}; setD({}); try { localStorage.removeItem(DRAFT + id); } catch {} }
  }
  function put(x, now) {
    if (ro) return; dirty.current = { ...dirty.current, ...x }; setD(dirty.current);
    try { localStorage.setItem(DRAFT + id, JSON.stringify(dirty.current)); } catch {}
    clearTimeout(tm.current); now ? flush() : tm.current = setTimeout(flush, 500);
  }
  useEffect(() => { const h = () => document.hidden && flush(); document.addEventListener('visibilitychange', h); addEventListener('pagehide', flush); if (Object.keys(d).length) flush(); return () => { document.removeEventListener('visibilitychange', h); removeEventListener('pagehide', flush); flush(); }; }, []);
  useLayoutEffect(() => { const t = ta.current; if (!t) return; const y = scrollY; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; if (scrollY !== y) scrollTo(0, y); }, [v.body, !!s]);
  useEffect(() => { if (s) document.title = v.title || 'بدون عنوان'; }, [v.title, !s]);
  if (!s) return <main className="script"><header className="bar"><a className="ic" href={link.home} aria-label="رجوع"><Icon n="back" /></a></header><p className="none">{ready() ? 'هالسكريبت محذوف أو مو موجود' : 'عم حمّل السكريبت'}</p></main>;
  const st = stepOf(v), wait = Object.keys(d).length || store.waiting('scripts:' + id), saved = !wait ? 'محفوظ' : store.online ? 'عم يحفظ' : 'محفوظ عالجهاز';
  return <main className="script" ref={box}>
    <header className="bar rise"><a className="ic" href={link.home} aria-label="رجوع للطريق"><Icon n="back" /></a><span className={'saved' + (wait ? ' busy' : '')} role="status">{ro ? 'للقراءة بس' : <>{!wait && <Icon n="check" />}{saved}</>}</span>
      <a className="btn" href={link.shoot(id)}><Icon n="play" />صوّر</a><button className="ic" aria-label="شارك رابط السكريبت" onClick={() => shareScript(s)}><Icon n="link" /></button><button className="ic" aria-label="خيارات" aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon n="more" /></button>
      {menu && <><div className="veil" onClick={() => setMenu(false)} /><div className="menu" onClick={() => setMenu(false)}>
        <button onClick={() => shareScript(s)}>شارك الرابط</button><button onClick={() => navigator.clipboard.writeText(plain(v)).then(() => toast('انتسخ السكريبت'), () => toast('المتصفح ما سمح بالنسخ'))}>انسخ النص</button>
        <button onClick={() => savePdf([v], false)}>نزّله PDF</button>
        {!TEAM && <button onClick={() => setHist(true)}>النسخ السابقة</button>}</div></>}
    </header>
    <section className="strip"><div className="line" data-route /><Stations label="مرحلة السكريبت" value={st} disabled={ro} onPick={i => { if (i === st) return; put({ status: STEPS[i][0] }, true); if (i === 4) toast('مبروك، السكريبت انتشر'); }} /></section>
    <article className="sheet">
      <div className="page">
        <textarea className="title" rows={1} aria-label="العنوان" placeholder="عنوان السكريبت" readOnly={ro} value={v.title || ''} onChange={e => put({ title: e.target.value.replace(/\n/g, ' ') })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ta.current.focus(); } }} />
        <div className="times">{['shoot', 'due'].map(k => (!ro || v[k]) && <When key={k} k={k} value={v[k]} disabled={ro} onChange={x => put(x, true)} />)}</div>
        {ro ? <Atts list={v.att} /> : <Attach list={v.att} onChange={att => put({ att }, true)} />}
        <textarea ref={ta} className="text" aria-label="نص السكريبت" placeholder={ro ? 'لسا فاضي' : 'اكتب متل ما بتحكي، وبيتحفظ لحاله'} readOnly={ro} value={v.body || ''} onChange={e => put({ body: e.target.value })} />
        <p className="by">{p.words > 0 && `${p.words} كلمة، حوالي ${time(p.sec)} كلام. `}{s.by && `آخر تعديل من ${s.by}، ${ago(s.updatedAt)}`}</p>
        {!ro && <button className="btn bad erase" onClick={() => setDel(true)}><Icon n="bin" />احذف السكريبت</button>}
      </div>
    </article>
    {hist && <History doc={id} onClose={() => setHist(false)} onDone={() => { dirty.current = {}; setD({}); }} />}
    {del && <Remove s={{ ...s, ...dirty.current }} before={x => { gone.current = x; }} onClose={() => setDel(false)} />}
  </main>;
}

const pref = (k, d) => { try { return Number(localStorage.getItem('shoot-' + k)) || d; } catch { return d; } };
export function Shoot({ id }) {
  const s = useScripts().find(x => x.id === id), [run, setRun] = useState(false), [n, setN] = useState(0), [speed, setSpeed] = useState(() => pref('speed', 5)), [size, setSize] = useState(() => pref('size', 40)), [flip, setFlip] = useState(false), box = useRef(), num = useRef();
  const p = useMemo(() => parse(s?.body), [s?.body]);
  useEffect(() => { try { localStorage.setItem('shoot-speed', speed); localStorage.setItem('shoot-size', size); } catch {} }, [speed, size]);
  useEffect(() => { document.title = 'وضع التصوير'; const f = () => { const b = box.current; if (b) app.scene?.progress(b.scrollTop / Math.max(1, b.scrollHeight - b.clientHeight)); }; f(); const b = box.current; b?.addEventListener('scroll', f, { passive: true }); return () => b?.removeEventListener('scroll', f); }, [!!s]);
  useEffect(() => { if (!run) return; let w, off = false; navigator.wakeLock?.request('screen').then(x => { off ? x.release() : w = x; }, () => {}); return () => { off = true; w?.release(); }; }, [run]);
  useEffect(() => { if (!n) return; if (num.current) gsap.fromTo(num.current, { scale: 1.7, opacity: 0 }, { scale: 1, opacity: 1, duration: .35, ease: 'power3.out' }); const t = setTimeout(() => { if (n === 1) setRun(true); setN(n - 1); }, 800); return () => clearTimeout(t); }, [n]);
  useEffect(() => { if (!run) return; const b = box.current; let y = b.scrollTop; const f = (_, dt) => { if (Math.abs(b.scrollTop - y) > 3) y = b.scrollTop; y += speed * 9 * Math.min(dt, 60) / 1000 * size / 40; b.scrollTop = y; if (y >= b.scrollHeight - b.clientHeight) setRun(false); }; gsap.ticker.add(f); return () => gsap.ticker.remove(f); }, [run, speed, size]);
  const toggle = () => { if (run || n) { setRun(false); setN(0); } else { const b = box.current; if (b.scrollTop >= b.scrollHeight - b.clientHeight - 2) b.scrollTop = 0; setN(3); } };
  useEffect(() => { const k = e => { if (e.target.matches('input,button,a')) { if (e.key !== 'Escape') return; } if (e.key === ' ') { e.preventDefault(); toggle(); } if (e.key === 'Escape') app.go(link.script(id)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
  return <main className={'shoot' + (run ? ' run' : '')}>
    <div className="sheet read" ref={box} onClick={toggle} style={{ fontSize: size }}><div className={flip ? 'flip' : ''}>
      {p.words ? p.parts.map((x, i) => <section key={i}>{x.name && <h2>{x.name}</h2>}<p>{x.text.trim()}</p></section>) : <p>هالسكريبت لسا فاضي</p>}</div></div>
    {n > 0 && <b className="count" ref={num} aria-live="assertive">{n}</b>}
    <div className="ctl rise"><a className="ic" href={link.script(id)} aria-label="رجوع للسكريبت"><Icon n="close" /></a>
      <button className="cta" disabled={!p.words} onClick={toggle}><Icon n={run || n ? 'pause' : 'play'} />{run || n ? 'وقّف' : 'ابدأ'}</button>
      <label>السرعة<input type="range" min="1" max="12" value={speed} onChange={e => setSpeed(+e.target.value)} /></label><label>الخط<input type="range" min="24" max="84" value={size} onChange={e => setSize(+e.target.value)} /></label>
      <button className="ic" aria-pressed={flip} aria-label="اعكس النص للمراية" onClick={() => setFlip(!flip)}><Icon n="flip" /></button></div>
    <div className="rail" data-route />
  </main>;
}

const ACT = { new: 'ضاف', edit: 'عدّل', delete: 'حذف', restore: 'رجّع' };
function History({ doc, onClose, onDone }) {
  const [list, setList] = useState(null), [one, setOne] = useState(null), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [more, setMore] = useState(false);
  const load = before => store.api(`history?${doc ? 'doc=' + doc : ''}${before ? '&before=' + before : ''}`).then(r => { setList(l => before ? [...l, ...r.versions] : r.versions); setMore(r.versions.length === 60); }, () => { setList(l => l || []); toast('السجل بدو اتصال بالنت'); });
  useEffect(() => { load(); }, []);
  const open = v => store.api('version?id=' + v.id).then(x => { setSure(false); setOne(x); }, () => toast('السجل بدو اتصال بالنت'));
  async function back() { setBusy(true); try { const d = { ...one.data, updatedAt: Date.now() }; delete d.by; await col.doc(one.doc).set(d, true); await store.sync(); toast('رجعت النسخة'); onDone?.(); setOne(null); doc ? onClose() : load(); } catch { toast('ما رجعت، تأكد من النت'); } setBusy(false); }
  async function rewind() { if (!sure) return setSure(true); setBusy(true); try { const r = await store.api('rewind', { before: one.id }); await store.sync(); toast(r.changed ? 'رجع ' + stats(r.changed) : 'كل شي متل ما كان'); setOne(null); load(); } catch { toast('ما رجعت، تأكد من النت'); } setBusy(false); }
  const body = !list ? <p className="none">عم حمّل السجل</p> : !list.length ? <p className="none">ما في تعديلات بآخر 24 ساعة</p> : <ul className="log">{list.map(v => <li key={v.id}><button onClick={() => open(v)}><i data-act={v.act} aria-hidden="true" /><span><b>{v.name} {ACT[v.act]} «{v.title || 'بدون عنوان'}»</b><small>{ago(v.at)}</small></span></button></li>)}{more && <li><button onClick={() => load(list.at(-1).id)}>اعرض أقدم</button></li>}</ul>;
  return <><Dialog label={doc ? 'النسخ السابقة' : 'السجل'} onClose={onClose}><p>كل شغلة بتضل هون 24 ساعة</p>{body}</Dialog>
    {one && <Dialog wide label={one.data.title || 'بدون عنوان'} onClose={() => setOne(null)}><p>{one.name} {ACT[one.act]}، {ago(one.upd)}</p><Diff a={one.prev} b={one.data} />
      <div className="acts"><button className="cta" disabled={busy} onClick={back}>رجّع هالنسخة</button>{!doc && <button className="btn" disabled={busy} onClick={rewind}>{sure ? 'متأكد؟ بترجع كل السكريبتات' : 'رجّع الكل لقبل هالتعديل'}</button>}</div></Dialog>}</>;
}
function Diff({ a, b }) {
  const flat = d => d ? [d.title || 'بدون عنوان', 'المرحلة: ' + STEPS[stepOf(d)][1], ...['type', 'owner', 'shoot', 'due'].filter(k => d[k]).map(k => ({ type: 'النوع: ', owner: 'المسؤول: ', shoot: 'وقت التصوير: ', due: 'وقت النزول: ' })[k] + (TIMES[k] ? when(d, k)?.full || d[k] : d[k])), ...(d.att || []).map(a => 'مرفق: ' + (a.u || a.name)), ...(d.body || '').split('\n')] : [];
  const out = useMemo(() => {
    const x = a ? flat(a) : flat(b), y = flat(b), n = x.length, m = y.length; if (n * m > 4e6) return y.map(t => ['', t]);
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const r = []; let i = 0, j = 0; while (i < n || j < m) { if (i < n && j < m && x[i] === y[j]) { r.push(['', x[i++]]); j++; } else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) r.push(['rem', x[i++]]); else r.push(['add', y[j++]]); } return r;
  }, [a, b]);
  return <div className="diff">{out.map(([c, t], i) => <p key={i} className={c}>{c && <span className="sr">{c === 'add' ? 'انضاف: ' : 'انحذف: '}</span>}{t || '\u00a0'}</p>)}</div>;
}

export function Team() {
  const [list, setList] = useState(null), [name, setName] = useState(''), [role, setRole] = useState('view'), [card, setCard] = useState(null), [busy, setBusy] = useState(false), [kick, setKick] = useState(null);
  const load = () => store.api('shares').then(r => setList(r.shares), () => setList(l => l || []));
  useEffect(() => { load(); }, []);
  const url = t => location.origin + '/t/' + t, send = s => share({ title: 'سكريبتات TechRoute', text: `أهلاً ${s.name}، هاد رابطك لسكريبتات TechRoute`, url: url(s.token) }, 'انتسخ الرابط');
  async function make(e) { e.preventDefault(); setBusy(true); try { const s = await store.api('share', { name, role }); setCard(s); setName(''); setRole('view'); load(); } catch { toast('ما انعمل الرابط، تأكد من النت'); } setBusy(false); }
  async function allow(s, role) { setList(l => l.map(x => x.id === s.id ? { ...x, role } : x)); try { await store.api('role', { id: s.id, role }); toast(role === 'edit' ? `${s.name} صار يقدر يعدّل` : `${s.name} صار يقرأ بس`); } catch { toast('ما تغيّرت، تأكد من النت'); load(); } }
  return <main className="team">
    <header className="bar rise"><a className="ic" href={link.home} aria-label="رجوع"><Icon n="back" /></a><h1>شارك مع فريقك</h1></header>
    <div className="cols">
      <form className="add rise" onSubmit={make}><label>اسم الشخص<input required maxLength={40} placeholder="مثلاً أحمد" value={name} onChange={e => setName(e.target.value)} /></label>
        <Allow name="new" value={role} onChange={setRole} /><button className="cta" disabled={busy}>اعمل رابط</button></form>
      {card && <Qr s={card} url={url(card.token)} send={() => send(card)} />}
      {list?.length > 0 && <section className="rise"><h2>معهم التطبيق</h2><ul className="people">{list.map(s => <li key={s.id}><span><b>{s.name}</b><small>{s.seen ? 'آخر دخول ' + ago(s.seen) : 'لسا ما فتحه'}</small></span><Allow name={s.id} value={s.role} onChange={v => allow(s, v)} />
        <div className="two"><button className="btn" onClick={() => setCard(s)}>الرابط</button><button className="btn bad" onClick={() => setKick(s)}>احذفه</button></div></li>)}</ul></section>}
    </div>
    {kick && <Dialog label={`تحذف ${kick.name}؟`} onClose={() => setKick(null)}><p>ما بيعود يقدر يدخل من هالرابط، وشغله بيضل محفوظ</p><div className="acts"><button className="btn bad" onClick={async () => { try { await store.api('unshare', { id: kick.id }); if (card?.id === kick.id) setCard(null); setKick(null); load(); toast('انحذف، ورابطه ما عاد يشتغل'); } catch { toast('ما انحذف، تأكد من النت'); } }}>احذفه</button><button className="btn" onClick={() => setKick(null)}>خلّيه</button></div></Dialog>}
  </main>;
}
function Allow({ name, value, onChange }) {
  return <div className="allow" role="radiogroup" aria-label="شو مسموح إله">{[['view', 'بيشوف بس'], ['edit', 'بيشوف ويعدّل']].map(([k, t]) => <label key={k}><input type="radio" name={'allow-' + name} checked={value === k} onChange={() => onChange(k)} /><span>{t}</span></label>)}</div>;
}
function Qr({ s, url, send }) {
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); }, [url]);
  return <div className="qr"><div dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label={'كود رابط ' + s.name} /><div><b>رابط {s.name}</b><p>خلّيه يصوّر الكود، أو ابعتله الرابط</p><button className="btn" onClick={send}><Icon n="send" />ابعت الرابط</button></div></div>;
}
function Password({ onClose }) {
  const [o, setO] = useState(''), [a, setA] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function go(e) { e.preventDefault(); setBusy(true); setErr(''); try { const { salt } = await store.api('me'), ns = store.salt(), [old, key] = await Promise.all([store.derive(o, salt), store.derive(a, ns)]); await store.api('password', { old, key, salt: ns }); toast('تغيّرت كلمة المرور'); onClose(); } catch (x) { setErr(x.code === 'password' ? 'كلمة المرور الحالية غلط' : x.code === 'wait' ? 'محاولات كتير، جرّب بعد ربع ساعة' : 'ما في اتصال، جرّب مرة تانية'); setBusy(false); } }
  return <Dialog label="غيّر كلمة المرور" onClose={onClose}><form className="pw" onSubmit={go}><label>الحالية<input type="password" required autoComplete="current-password" value={o} onChange={e => setO(e.target.value)} /></label><label>الجديدة<input type="password" required minLength={8} autoComplete="new-password" value={a} onChange={e => setA(e.target.value)} /></label>{err && <p className="err" role="alert">{err}</p>}<button className="cta" disabled={busy}>{busy ? 'لحظة' : 'غيّرها'}</button></form></Dialog>;
}
