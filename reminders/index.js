// Cloudflare Pages has no timer, so this small Worker checks the times every five minutes.
import { deleteOldLog } from '../shared/log.js';
import { sendDueReminders } from '../shared/remind.js';
export default {
  async scheduled(event, env) {
    await deleteOldLog(env.DB, Date.now()).catch((error) => console.error('sweep', error?.message));
    console.log('reminders sent', await sendDueReminders(env.DB, Date.now()));
  },
};
