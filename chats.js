import { cli, Strategy } from '@jackwener/opencli/registry';
import { WA_DOMAIN, ensureReady, listChats } from './utils.js';

cli({
  site: 'whatsapp',
  name: 'chats',
  description: 'List recent WhatsApp chats with last message and unread count',
  access: 'read',
  example: 'opencli whatsapp chats --limit 20',
  domain: WA_DOMAIN,
  strategy: Strategy.UI,
  browser: true,
  siteSession: 'persistent',
  args: [
    { name: 'limit', type: 'int', default: 20, help: 'Number of chats (default 20)' },
    { name: 'archived', type: 'bool', default: false, help: 'Include archived chats' },
  ],
  columns: ['name', 'time', 'unread', 'lastSender', 'lastMessage'],
  func: async (page, kwargs) => {
    await ensureReady(page);
    return listChats(page, { limit: kwargs.limit, includeArchived: kwargs.archived });
  },
});
