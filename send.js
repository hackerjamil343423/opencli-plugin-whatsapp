import { cli, Strategy } from '@jackwener/opencli/registry';
import { ArgumentError } from '@jackwener/opencli/errors';
import { WA_DOMAIN, ensureReady, openChat, sendText } from './utils.js';

cli({
  site: 'whatsapp',
  name: 'send',
  description: 'Send a text message to a WhatsApp chat',
  access: 'write',
  example: 'opencli whatsapp send "John Doe" "Hello!"',
  domain: WA_DOMAIN,
  strategy: Strategy.UI,
  browser: true,
  siteSession: 'persistent',
  args: [
    { name: 'chat', positional: true, required: true, help: 'Exact chat name, or phone number with country code' },
    { name: 'message', positional: true, required: true, help: 'Message text' },
  ],
  columns: ['status', 'chat', 'message'],
  func: async (page, kwargs) => {
    const message = String(kwargs.message ?? '').trim();
    if (!message) throw new ArgumentError('Message cannot be empty');
    await ensureReady(page);
    const chat = await openChat(page, kwargs.chat);
    const res = await sendText(page, message);
    return [{ status: res.status || 'sent', chat, message, id: res.id }];
  },
});
