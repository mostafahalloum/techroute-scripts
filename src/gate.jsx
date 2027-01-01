import { useEffect, useState } from 'react';
import { store } from './store.js';
import logo from './logo.svg?raw';
const ERR = { password: 'كلمة المرور غلط', wait: 'محاولات كتير، جرّب بعد ربع ساعة', code: 'رابط التجهيز مو صحيح', done: 'التطبيق مجهّز من قبل، سجّل دخولك' };
export function Gate({ why, code, onDone }) {
  const setup = why === 'setup', [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const say = { revoked: 'هالرابط ما عاد يشتغل، اطلب رابط جديد من مسؤول المحتوى', offline: 'ما في اتصال، افتح التطبيق مرة تانية لما يرجع النت', new: 'التطبيق لسا ما تجهّز، افتح رابط التجهيز اللي وصلك' }[why];
  useEffect(() => setErr(''), [a, b]);
  async function go(e) {
    e.preventDefault(); if (setup && a !== b) return setErr('الكلمتين مو متل بعض');
    setBusy(true);
    try {
      const salt = setup ? store.salt() : (await store.api('me')).salt, key = await store.derive(a, salt);
      await store.api(setup ? 'setup' : 'login', setup ? { code, key, salt } : { key }); await store.signIn(); onDone();
    } catch (x) { setErr(ERR[x.code] || 'ما في اتصال، جرّب مرة تانية'); setBusy(false); }
  }
  return <main className="gate"><div dangerouslySetInnerHTML={{ __html: logo }} />
    {say ? <p role="status">{say}</p> : <form onSubmit={go}>
      <h1>{setup ? 'اختار كلمة مرور للأدمن' : 'أهلاً، سجّل دخولك'}</h1>
      {why === 'signin' && /^\/(script|shoot)/.test(location.pathname) && <p>إذا معك رابط من الفريق، افتحه أول مرة وبعدها ارجع لرابط السكريبت</p>}
      {setup && <p>احفظها بمكان آمن، ما في طريقة نرجّعها إذا ضاعت</p>}
      <input type="text" name="username" defaultValue="TechRoute" autoComplete="username" hidden />
      <label>كلمة المرور<input type="password" required minLength={8} autoComplete={setup ? 'new-password' : 'current-password'} value={a} onChange={e => setA(e.target.value)} autoFocus /></label>
      {setup && <label>اكتبها مرة تانية<input type="password" required autoComplete="new-password" value={b} onChange={e => setB(e.target.value)} /></label>}
      {err && <p className="err" role="alert">{err}</p>}
      <button className="cta" disabled={busy}>{busy ? 'لحظة' : setup ? 'جهّز التطبيق' : 'دخول'}</button>
    </form>}
  </main>;
}
