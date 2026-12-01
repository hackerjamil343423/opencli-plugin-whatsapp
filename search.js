import { cli, Strategy } from '@jackwener/opencli/registry';
import { WA_DOMAIN, ensureReady, searchStore } from './utils.js';

cli({
  site: 'whatsapp',
  name: 'search',
  description: 'Search chat names and loaded message text (newest first)',
  access: 'read',
  example: 'opencli whatsapp search "invoice"',
  domain: WA_DOMAIN,
  strategy: Strategy.UI,
  browser: true,
  siteSession: 'persistent',
  args: [
    { name: 'query', positional: true, required: true, help: 'Text to search for' },
    { name: 'limit', type: 'int', default: 30, help: 'Max results (default 30)' },
  ],
  columns: ['section', 'chat', 'time', 'sender', 'text'],
  func: async (page, kwargs) => {
    await ensureReady(page);
    return searchStore(page, kwargs.query, kwargs.limit);
  },
});
