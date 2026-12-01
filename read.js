import { cli, Strategy } from '@jackwener/opencli/registry';
import { CommandExecutionError } from '@jackwener/opencli/errors';
import { WA_DOMAIN, ensureReady, resolveChat, readMessages } from './utils.js';

cli({
  site: 'whatsapp',
  name: 'read',
  description: 'Read the latest messages of a WhatsApp chat (does not mark it as read)',
  access: 'read',
  example: 'opencli whatsapp read "John Doe" --limit 20',
  domain: WA_DOMAIN,
  strategy: Strategy.UI,
  browser: true,
  siteSession: 'persistent',
  args: [
    { name: 'chat', positional: true, required: true, help: 'Chat name (exact or unique part) or phone number' },
    { name: 'limit', type: 'int', default: 20, help: 'Number of messages (default 20)' },
  ],
  columns: ['time', 'sender', 'type', 'text'],
  func: async (page, kwargs) => {
    await ensureReady(page);
    const chat = await resolveChat(page, kwargs.chat);
    if (!chat) throw new CommandExecutionError(`No chat found named "${kwargs.chat}"`, 'List chats with: opencli whatsapp chats');
    const rows = await readMessages(page, chat.id, kwargs.limit);
    if (rows && rows.error) throw new CommandExecutionError(rows.error);
    return rows;
  },
});
