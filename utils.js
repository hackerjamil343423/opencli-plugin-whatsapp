// Shared helpers for the WhatsApp Web adapter.
//
// Reads go through WhatsApp Web's own in-page data store (window.require
// 'WAWebCollections'), which works even when the tab is in the background and
// does NOT mark chats as read. Sending opens the chat and types into the real
// composer, exactly like a person would.
import { AuthRequiredError, CommandExecutionError, ArgumentError } from '@jackwener/opencli/errors';

export const WA_DOMAIN = 'web.whatsapp.com';
export const WA_URL = 'https://web.whatsapp.com/';
const COMPOSER = '#main footer [data-testid="conversation-compose-box-input"], #main footer [contenteditable="true"][role="textbox"]';

/** Make sure the tab is on WhatsApp Web, logged in, and its data store is loaded. */
export async function ensureReady(page, timeoutSec = 60) {
    const host = await page.evaluate('location.host').catch(() => '');
    if (host !== WA_DOMAIN) await page.goto(WA_URL);
    const probe = `(() => {
        try {
            if (document.querySelector('#pane-side') && window.require && window.require('WAWebCollections').Chat.getModelsArray().length) return 'ready';
        } catch (e) {}
        const t = document.body ? document.body.innerText : '';
        if (/open in another window|Use here/i.test(t)) return 'elsewhere';
        if (/Log into WhatsApp|Scan to log in|Use WhatsApp on your computer|Link with phone number/i.test(t)) return 'login';
        return 'loading';
    })()`;
    let state = 'loading';
    for (let i = 0; i < timeoutSec; i++) {
        state = await page.evaluate(probe).catch(() => 'loading');
        if (state === 'ready') return;
        if ((state === 'login' && i > 5) || (state === 'elsewhere' && i > 2)) break;
        await page.wait(1);
    }
    if (state === 'elsewhere') {
        throw new CommandExecutionError('WhatsApp Web is open in another tab or window', 'WhatsApp allows one tab. Close your other WhatsApp Web tab, or click "Use here" in the OpenCLI tab, then retry.');
    }
    if (state === 'login') {
        throw new AuthRequiredError(WA_DOMAIN, 'WhatsApp Web is not logged in', 'Open https://web.whatsapp.com in Chrome and scan the QR code with your phone.');
    }
    throw new CommandExecutionError('WhatsApp Web did not finish loading', 'Check that https://web.whatsapp.com opens normally in Chrome, then retry.');
}

// In-page helpers shared by every evaluate() below.
const PRELUDE = `
    const clean = (s) => String(s || '').replace(/[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/g, '').replace(/\\s+/g, ' ').trim();
    const C = window.require('WAWebCollections');
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (t) => { if (!t) return ''; const d = new Date(t * 1000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const chatTitle = (c) => clean(c.formattedTitle || c.name || (c.contact && (c.contact.name || c.contact.pushname)) || (c.id && c.id.user));
    const isRealChat = (c) => c && c.id && !/status@broadcast/.test(c.id._serialized) && c.id.server !== 'newsletter';
    const MEDIA = { image: 'Photo', video: 'Video', ptt: 'Voice message', audio: 'Audio', document: 'Document', sticker: 'Sticker', location: 'Location', vcard: 'Contact', multi_vcard: 'Contacts', poll_creation: 'Poll', revoked: 'This message was deleted', call_log: 'Call' };
    const msgText = (m) => {
        if (!m) return '';
        if (m.type === 'chat') return clean(m.body);
        const label = MEDIA[m.type] || m.type;
        const extra = clean(m.caption || m.filename || (m.type === 'poll_creation' ? m.pollName : '') || '');
        return extra ? label + ': ' + extra : label;
    };
    const senderName = (m) => {
        if (!m) return '';
        if (m.id && m.id.fromMe) return 'You';
        const s = m.senderObj;
        return clean((s && (s.name || s.formattedName || s.pushname)) || (m.author && m.author.user) || (m.from && m.from.user) || '');
    };
    const findChats = (q) => {
        const all = C.Chat.getModelsArray().filter(isRealChat);
        const lower = q.toLowerCase();
        const digits = q.replace(/[^\\d]/g, '');
        const exact = all.filter((c) => chatTitle(c).toLowerCase() === lower);
        if (exact.length) return exact;
        if (/^\\+?[\\d\\s()-]{7,}$/.test(q)) {
            const byNum = all.filter((c) => c.id.user === digits || (c.contact && c.contact.phoneNumber && c.contact.phoneNumber.user === digits));
            if (byNum.length) return byNum;
        }
        return all.filter((c) => chatTitle(c).toLowerCase().includes(lower));
    };
`;

/** List chats sorted by most recent activity (pinned first, like WhatsApp). */
export async function listChats(page, { limit = 20, unreadOnly = false, includeArchived = false } = {}) {
    return page.evaluate(`(() => {
        ${PRELUDE}
        let chats = C.Chat.getModelsArray().filter(isRealChat);
        if (!${includeArchived ? 'true' : 'false'}) chats = chats.filter((c) => !c.archive);
        if (${unreadOnly ? 'true' : 'false'}) chats = chats.filter((c) => c.unreadCount > 0 || c.unreadCount === -1);
        chats.sort((a, b) => ((b.pin || 0) - (a.pin || 0)) || ((b.t || 0) - (a.t || 0)));
        return chats.slice(0, ${Number(limit) || 20}).map((c) => {
            const msgs = c.msgs ? c.msgs.getModelsArray() : [];
            const last = msgs[msgs.length - 1];
            const group = !!(c.isGroup || (c.id && c.id.server === 'g.us'));
            return {
                name: chatTitle(c),
                time: fmt(c.t),
                unread: c.unreadCount === -1 ? 1 : (c.unreadCount || 0),
                group,
                lastSender: last && (group || (last.id && last.id.fromMe)) ? senderName(last) : '',
                lastMessage: msgText(last).slice(0, 200),
                id: c.id._serialized,
            };
        });
    })()`);
}

/** Resolve a chat by exact name, phone number, or a single partial match. Returns its serialized id. */
export async function resolveChat(page, target) {
    const wanted = String(target || '').trim();
    if (!wanted) throw new ArgumentError('Chat name is required', 'Example: opencli whatsapp read "John"');
    const found = await page.evaluate(`(() => {
        ${PRELUDE}
        const hits = findChats(${JSON.stringify(wanted)});
        return hits.slice(0, 10).map((c) => ({ id: c.id._serialized, name: chatTitle(c) }));
    })()`);
    if (!found || found.length === 0) return null;
    const names = [...new Set(found.map((f) => f.name))];
    if (found.length > 1 && names.length > 1) {
        throw new ArgumentError(`"${wanted}" matches several chats: ${names.join(', ')}`, 'Use the exact chat name.');
    }
    return found[0];
}

/** Read the last `limit` messages of a chat from the store (loads older history as needed; does not mark as read). */
export async function readMessages(page, chatId, limit) {
    return page.evaluate(`(async () => {
        ${PRELUDE}
        const chat = C.Chat.get(${JSON.stringify(chatId)});
        if (!chat) return { error: 'chat not found' };
        const L = window.require('WAWebChatLoadMessages');
        const limit = ${Number(limit) || 20};
        const SKIP = new Set(['e2e_notification', 'notification_template', 'gp2', 'protocol', 'ciphertext', 'notification', 'broadcast_notification']);
        const visible = () => chat.msgs.getModelsArray().filter((m) => !SKIP.has(m.type));
        for (let i = 0; i < 20 && visible().length < limit; i++) {
            const before = chat.msgs.length;
            try { await L.loadEarlierMsgs({ chat }); } catch (e) { break; }
            if (chat.msgs.length === before) break;
        }
        const ACK = { '-1': 'failed', 0: 'pending', 1: 'sent', 2: 'delivered', 3: 'read', 4: 'played' };
        return visible().slice(-limit).map((m) => ({
            time: fmt(m.t),
            sender: senderName(m),
            fromMe: !!(m.id && m.id.fromMe),
            type: m.type === 'chat' ? 'text' : m.type,
            text: msgText(m),
            quoted: m.quotedMsg ? msgText(m.quotedMsg).slice(0, 120) : '',
            status: m.id && m.id.fromMe ? (ACK[m.ack] || '') : '',
            id: m.id ? m.id.id : '',
        }));
    })()`);
}

/** Search loaded chat names and recent message text in the store. */
export async function searchStore(page, query, limit) {
    return page.evaluate(`(async () => {
        ${PRELUDE}
        const q = ${JSON.stringify(String(query))}.toLowerCase();
        const out = [];
        for (const c of C.Chat.getModelsArray().filter(isRealChat)) {
            if (chatTitle(c).toLowerCase().includes(q)) out.push({ section: 'chat', chat: chatTitle(c), time: fmt(c.t), sender: '', text: '' });
        }
        const msgs = C.Msg.getModelsArray().filter((m) => m.type === 'chat' || m.caption || m.filename);
        msgs.sort((a, b) => (b.t || 0) - (a.t || 0));
        for (const m of msgs) {
            const text = msgText(m);
            if (!text.toLowerCase().includes(q)) continue;
            const chat = C.Chat.get(m.id.remote) || null;
            out.push({ section: 'message', chat: chat ? chatTitle(chat) : clean(m.id.remote.user), time: fmt(m.t), sender: senderName(m), text: text.slice(0, 200) });
        }
        return out.slice(0, ${Number(limit) || 30});
    })()`);
}

export async function currentChatId(page) {
    return page.evaluate(`(() => { try { const c = window.require('WAWebCollections').Chat.getModelsArray().find((x) => x.active); return c ? c.id._serialized : ''; } catch (e) { return ''; } })()`);
}

/** Open a chat in the UI (needed for sending). Accepts names or phone numbers (opens new chats by number). */
export async function openChat(page, target) {
    const wanted = String(target || '').trim();
    const hit = await resolveChat(page, wanted);
    if (hit) {
        if ((await currentChatId(page)) !== hit.id) {
            await page.evaluate(`(async () => {
                const C = window.require('WAWebCollections');
                await window.require('WAWebCmd').Cmd.openChatBottom({ chat: C.Chat.get(${JSON.stringify(hit.id)}) });
            })()`);
        }
        for (let i = 0; i < 20; i++) {
            if ((await currentChatId(page)) === hit.id && await page.evaluate(`!!document.querySelector(${JSON.stringify(COMPOSER)})`)) return hit.name;
            await page.wait(0.5);
        }
        throw new CommandExecutionError(`Could not open the chat "${hit.name}"`);
    }
    if (/^\+?[\d\s()-]{7,}$/.test(wanted)) {
        const phone = wanted.replace(/[^\d]/g, '');
        await page.goto(`${WA_URL}send?phone=${phone}`);
        await ensureReady(page);
        for (let i = 0; i < 25; i++) {
            if (await page.evaluate(`!!document.querySelector(${JSON.stringify(COMPOSER)})`)) return wanted;
            if (await page.evaluate(`/phone number shared via url is invalid/i.test(document.body.innerText)`)) {
                throw new CommandExecutionError(`The number ${wanted} is not on WhatsApp`);
            }
            await page.wait(1);
        }
        throw new CommandExecutionError(`Could not open a chat with ${wanted}`);
    }
    throw new CommandExecutionError(`No chat found named "${wanted}"`, 'Check the name with: opencli whatsapp chats, or pass a phone number with country code (e.g. +905551234567).');
}

/** Put `text` in the open chat's composer (works in a background tab). Returns true when the box holds the text. */
export async function fillComposer(page, text) {
    return page.evaluate(`(async () => {
        const box = document.querySelector(${JSON.stringify(COMPOSER)});
        if (!box) return { ok: false, reason: 'message box not found' };
        box.focus();
        if ((box.innerText || '').trim()) { const ed = box.__lexicalEditor; if (ed) { ed.setEditorState(ed.parseEditorState(JSON.stringify({ root: { children: [{ children: [], direction: null, format: '', indent: 0, type: 'paragraph', version: 1 }], direction: null, format: '', indent: 0, type: 'root', version: 1 } }))); } }
        await new Promise((r) => setTimeout(r, 150));
        if ((box.innerText || '').trim()) return { ok: false, reason: 'message box already contains a draft that could not be cleared' };
        box.focus();
        if (box.__lexicalEditor) box.__lexicalEditor.focus();
        { const sel = window.getSelection(); const rg = document.createRange(); rg.selectNodeContents(box); rg.collapse(false); sel.removeAllRanges(); sel.addRange(rg); }
        await new Promise((r) => setTimeout(r, 150));
        const text = ${JSON.stringify(String(text).replace(/\r\n/g, '\n'))};
        // A synthetic paste keeps line breaks and emoji; plain insertText drops newlines in WhatsApp's editor.
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 400));
        if (!(box.innerText || '').trim()) {
            document.execCommand('insertText', false, text);
            await new Promise((r) => setTimeout(r, 400));
        }
        const got = (box.innerText || '').replace(/\\s+/g, '');
        return { ok: got === text.replace(/\\s+/g, ''), got: (box.innerText || '').slice(0, 80) };
    })()`);
}

export async function clearComposer(page) {
    await page.evaluate(`(() => { const box = document.querySelector(${JSON.stringify(COMPOSER)}); if (!box) return; const ed = box.__lexicalEditor; if (ed) { ed.setEditorState(ed.parseEditorState(JSON.stringify({ root: { children: [{ children: [], direction: null, format: '', indent: 0, type: 'paragraph', version: 1 }], direction: null, format: '', indent: 0, type: 'root', version: 1 } }))); } })()`);
}

/** Type text into the open chat's composer and send it; verify via the store that it was sent. */
export async function sendText(page, text) {
    const filled = await fillComposer(page, text);
    if (!filled?.ok) {
        await clearComposer(page);
        throw new CommandExecutionError(`Could not type the message (${filled?.reason || 'text mismatch'}); nothing was sent`);
    }
    const startedAt = Math.floor(Date.now() / 1000) - 5;
    const expected = String(text).replace(/\s+/g, '').slice(0, 60);
    const result = await page.evaluate(`(async () => {
        ${PRELUDE}
        const btn = document.querySelector('#main footer button[aria-label="Send"], #main footer [data-icon="send"], #main footer [data-icon="wds-ic-send-filled"]');
        if (!btn) return { ok: false, stage: 'send button not found' };
        (btn.closest('button') || btn).click();
        const chat = C.Chat.getModelsArray().find((c) => c.active);
        for (let i = 0; i < 40; i++) {
            await new Promise((r) => setTimeout(r, 500));
            const m = chat && chat.msgs.getModelsArray().slice(-5).reverse().find((x) => x.id.fromMe && x.t >= ${startedAt} && String(x.body || '').replace(/\\s+/g, '').includes(${JSON.stringify(expected)}));
            if (m && m.ack >= 1) return { ok: true, id: m.id.id, status: ({ 1: 'sent', 2: 'delivered', 3: 'read', 4: 'played' })[m.ack] || 'sent' };
            if (m && i === 39) return { ok: true, id: m.id.id, status: 'pending' };
        }
        return { ok: false, stage: 'not confirmed' };
    })()`);
    if (!result?.ok) {
        if (result?.stage === 'send button not found') {
            await clearComposer(page);
            throw new CommandExecutionError('Send button not found; nothing was sent');
        }
        throw new CommandExecutionError('Message was submitted but did not show up in the chat', 'Check WhatsApp before retrying, so you do not send it twice.');
    }
    return result;
}
