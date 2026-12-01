# opencli-plugin-whatsapp

WhatsApp Web commands for [OpenCLI](https://github.com/jackwener/OpenCLI). You can list your chats, read and search messages, see what's unread, and send texts from the terminal.

Reading uses WhatsApp Web's own in-page data, so it works in a background tab and **does not mark chats as read**. Sending types into the real message box, the same way a person would, then checks that the message actually went out.

## Install

```bash
opencli plugin install github:hackerjamil343423/opencli-plugin-whatsapp
```

Open a new terminal afterwards so OpenCLI picks up the commands.

**You need:** OpenCLI 2.0.3 or newer, set up with Chrome (Browser Bridge), and WhatsApp Web logged in. Open https://web.whatsapp.com once and scan the QR code with your phone.

## Commands

| Command | What it does |
|---|---|
| `opencli whatsapp chats [--limit 20] [--archived]` | Recent chats with last message and unread count |
| `opencli whatsapp unread [--limit 30] [--archived]` | Only chats with unread messages |
| `opencli whatsapp read <chat> [--limit 20]` | Latest messages in a chat (doesn't mark it read) |
| `opencli whatsapp search <query> [--limit 30]` | Search chat names and loaded message text |
| `opencli whatsapp send <chat> <message>` | Send a text message |

`<chat>` can be the exact chat name, a unique part of it, or a phone number with country code (e.g. `+905551234567`). `send` can start a new chat by phone number.

### Examples

```bash
opencli whatsapp chats --limit 10
opencli whatsapp unread
opencli whatsapp read "John Doe" --limit 30
opencli whatsapp search "invoice"
opencli whatsapp send "John Doe" "Hello!"
opencli whatsapp send +905551234567 "Hi, this is a new chat"

# JSON output for scripts or AI agents
opencli whatsapp unread -f json
```

## Troubleshooting

- **"WhatsApp Web is not logged in"**: open https://web.whatsapp.com in Chrome and scan the QR code.
- **"open in another tab or window"**: WhatsApp allows only one Web tab. Close the other one, or click **Use here** in the OpenCLI tab.
- **"matches several chats"**: use the exact chat name.
- **"submitted but did not show up"**: check WhatsApp before retrying, so you don't send the message twice.

## Notes

- This relies on WhatsApp Web internals, which can change without warning. If a command breaks, please open an issue.
- `search` only covers messages WhatsApp Web has already loaded in the browser, not your full history.
- Use responsibly. Automated or bulk messaging can get your number banned by WhatsApp.
- This is a community plugin and isn't affiliated with WhatsApp or Meta.

## Uninstall

```bash
opencli plugin uninstall whatsapp
```

## License

MIT
