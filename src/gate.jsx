import { useEffect, useState } from 'react';
import { store } from './store.js';
import logo from './logo.svg?raw';
const ERROR_TEXT = {
  password: 'كلمة المرور غلط',
  wait: 'محاولات كتير، جرّب بعد ربع ساعة',
  code: 'رابط التجهيز مو صحيح',
  done: 'التطبيق مجهّز من قبل، سجّل دخولك',
};

// The sign-in page; also used once to set the admin password.
export function Gate({ why, code, onDone }) {
  const isSetup = why === 'setup';
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [errorText, setErrorText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const statusText = {
    revoked: 'هالرابط ما عاد يشتغل، اطلب رابط جديد من مسؤول المحتوى',
    offline: 'ما في اتصال، افتح التطبيق مرة تانية لما يرجع النت',
    new: 'التطبيق لسا ما تجهّز، افتح رابط التجهيز اللي وصلك',
  }[why];
  useEffect(() => setErrorText(''), [password, repeated]);
  async function submit(event) {
    event.preventDefault();
    if (isSetup && password !== repeated) return setErrorText('الكلمتين مو متل بعض');
    setIsBusy(true);
    try {
      const salt = isSetup ? store.salt() : (await store.api('me')).salt;
      const key = await store.derive(password, salt);
      await store.api(isSetup ? 'setup' : 'login', isSetup ? { code, key, salt } : { key });
      await store.signIn();
      onDone();
    } catch (error) {
      setErrorText(ERROR_TEXT[error.code] || 'ما في اتصال، جرّب مرة تانية');
      setIsBusy(false);
    }
  }
  return (
    <main className="gate">
      <div dangerouslySetInnerHTML={{ __html: logo }} />
      {statusText ? (
        <p role="status">{statusText}</p>
      ) : (
        <form onSubmit={submit}>
          <h1>{isSetup ? 'اختار كلمة مرور للأدمن' : 'أهلاً، سجّل دخولك'}</h1>
          {why === 'signin' && /^\/(script|shoot)/.test(location.pathname) && (
            <p>إذا معك رابط من الفريق، افتحه أول مرة وبعدها ارجع لرابط السكريبت</p>
          )}
          {isSetup && <p>احفظها بمكان آمن، ما في طريقة نرجّعها إذا ضاعت</p>}
          <input type="text" name="username" defaultValue="TechRoute" autoComplete="username" hidden />
          <label>
            كلمة المرور
            <input
              type="password"
              required
              minLength={8}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoFocus
            />
          </label>
          {isSetup && (
            <label>
              اكتبها مرة تانية
              <input
                type="password"
                required
                autoComplete="new-password"
                value={repeated}
                onChange={(event) => setRepeated(event.target.value)}
              />
            </label>
          )}
          {errorText && (
            <p className="err" role="alert">
              {errorText}
            </p>
          )}
          <button className="cta" disabled={isBusy}>
            {isBusy ? 'لحظة' : isSetup ? 'جهّز التطبيق' : 'دخول'}
          </button>
        </form>
      )}
    </main>
  );
}
