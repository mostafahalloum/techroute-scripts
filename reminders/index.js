// Cloudflare Pages has no timer, so this small Worker checks the times every five minutes.
import { sweep } from '../shared/log.js';
import { run } from '../shared/remind.js';
export default { async scheduled(e, env) { await sweep(env.DB, Date.now()).catch(x => console.error('sweep', x?.message)); console.log('reminders sent', await run(env.DB, Date.now())); } };
