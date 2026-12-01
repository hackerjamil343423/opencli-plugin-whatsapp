import { cli, Strategy } from '@jackwener/opencli/registry';
import { WA_DOMAIN, ensureReady, listChats } from './utils.js';

cli({
  site: 'whatsapp',
  name: 'unread',
  description: 'List WhatsApp chats that have unread messages',
  access: 'read',
  example: 'opencli whatsapp unread',
  domain: WA_DOMAIN,
  strategy: Strategy.UI,
  browser: true,
  siteSession: 'persistent',
  args: [
    { name: 'limit', type: 'int', default: 30, help: 'Max chats to return (default 30)' },
    { name: 'archived', type: 'bool', default: false, help: 'Include archived chats' },
  ],
  columns: ['name', 'time', 'unread', 'lastSender', 'lastMessage'],
  func: async (page, kwargs) => {
    await ensureReady(page);
    return listChats(page, { limit: kwargs.limit, unreadOnly: true, includeArchived: kwargs.archived });
  },
});
