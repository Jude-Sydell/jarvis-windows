# Jarvis for Windows

A personal assistant that lives on your PC. A globe of dots in the middle of the screen, a 24-hour clock, and lines out to what matters today: classes, deadlines, email that needs you, your calendar, grades, stocks. Click the globe to chat, or double-click it to talk.

The AI, the voice and your data stay on your own PC. No account and no subscription.

> **Early work.** This is a port of [Jarvis for Mac](https://github.com/Jude-Sydell/jarvis). It installs and runs in automatic checks on Windows, but **nobody has used it on a PC of their own yet**, and talking to him out loud is untried. Version 0.1.0 is the first one you can download, so expect rough edges, and please [say what broke](https://github.com/Jude-Sydell/jarvis-windows/issues). [PORTING.md](PORTING.md) says what is done, what is tested and what is missing.

## What he does

- **Your day at a glance.** School assignments and tests (Schoology), grades (Infinite Campus), any calendar link, Gmail, and a stock watchlist, all on one globe.
- **Talks back.** Ask "what's due this week?", "add study time tomorrow at 4", "will it rain tomorrow in Portland, Maine?".
- **Looks things up.** News, scores, opening hours, prices.
- **Drafts email replies.** Important email that clearly needs an answer gets a draft in your Gmail Drafts. He never sends.
- **Remembers.** "Remember Maya's birthday is March 3."
- **On your phone.** A private, password-protected link with a home-screen app and notifications (optional, through Tailscale).
- **Yours to style.** Palettes, globes, clocks, lettering, saved looks, what he calls you, how fast he talks and how much he says.

With the helper, which the installer builds on your PC from [its source](win/JarvisHelper.cs):

- **The drop-down tab.** Press **Ctrl+Alt+Space** in any app and he listens.
- **"Hey Jarvis"**, or words of your own, and he can learn to wake only for your voice.
- **Emergency stop.** Escape twice, anywhere.

Not on Windows yet: seeing your screen and using your apps (pilot mode), photos, and changing the calendars in other apps. He says so if you ask.

## What you need

- Windows 11, or Windows 10 version 22H2. 16 GB of memory is recommended.
- A graphics card is recommended for the AI. Without one, answers can take minutes, and the first one after starting takes longest.
- About 12 GB of free space, or 18 if Ollama isn't on the PC yet.

## Install

Open the Start menu, type **PowerShell**, press **Enter**, paste this line and press **Enter**:

```powershell
irm https://raw.githubusercontent.com/Jude-Sydell/jarvis-windows/main/install.ps1 | iex
```

It asks no questions and needs no administrator. To read it first, open [install.ps1](install.ps1). Run it again to update; your data is kept, and if the new version doesn't start, the old one is put back.

His voice and hearing (about 800 MB) and then the AI (Qwen3.5 9B, about 7.6 GB) keep downloading in the background, with a line at the bottom of his window showing how far along they are.

### Smart App Control

On some Windows 11 PCs, Smart App Control blocks programs it doesn't know, and that can include the helper. Jarvis then runs without the tab and the wake phrase, and says so under Sources. Everything in his own window should still work. You don't need to turn Smart App Control off for Jarvis, and I don't suggest it.

### What it puts on your PC

| Where | What |
|---|---|
| `%LOCALAPPDATA%\Jarvis\app` | Jarvis himself |
| `%LOCALAPPDATA%\Jarvis\data` | Your data: settings, chats, memory, sign-ins, and the voice files |
| `%LOCALAPPDATA%\Jarvis\runtime` | Node.js, and Ollama if it wasn't already running on your PC |
| `%LOCALAPPDATA%\Jarvis\models` | The AI model, if Jarvis brought Ollama |
| Start menu, and Settings, Apps | A shortcut, an entry to uninstall him, and a line that starts him when you sign in |

## Connect your things

Open **Sources** on the globe. What you enter stays in the data folder on your PC.

| Source | What to do |
|---|---|
| **Calendar** | Paste an iCal link. In Google Calendar settings, pick your calendar and copy the "Secret address in iCal format". A link can only be read, so events you add by asking are kept in Jarvis. |
| **Gmail** | Turn on 2-Step Verification, make an [app password](https://myaccount.google.com/apppasswords), and enter your address and that password. He reads mail and saves drafts. He never sends. |
| **Schoology**, **Infinite Campus** | Sign in once in the window that opens. Your password isn't saved. |
| **Phone** | Follow the steps to install Tailscale and set a password. |

## Privacy

After the downloads, Jarvis goes online only for what you connected and for what you ask him to look up. For news, scores and prices he sends a few search words to DuckDuckGo; for a forecast he sends the name of the town to Open-Meteo. The microphone is only turned into words on your PC. The helper talks to Jarvis on your PC and nothing else, never reads your screen, and never presses a key for you.

## Uninstall

Settings, Apps, Installed apps, Jarvis, Uninstall. Your data and the AI model stay in case you come back. To remove those too:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Jarvis\app\uninstall.ps1" -All
```

## Work on it

```bash
npm ci --ignore-scripts
npm test
npm start
```

The tests make no sound and need no Windows. Without the helper Jarvis runs at http://localhost:4477 in any browser. What belongs to Windows is in `platform/` and `win/`; nothing else may call it, and a test checks that.

## Credits

- Voice: [Chatterbox Turbo](https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX) by Resemble AI (MIT), with [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (Apache 2.0) as a backup. The speakers are p254, p256 and p287 from the CSTR VCTK Corpus, University of Edinburgh (CC BY 4.0), as prepared by [Kyutai](https://huggingface.co/kyutai/tts-voices).
- Hearing: [Moonshine base](https://huggingface.co/onnx-community/moonshine-base-ONNX) by Useful Sensors (MIT).
- Voice check: [WeSpeaker ResNet34](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34), trained on VoxCeleb (Apache 2.0).
- AI: [Qwen3.5](https://ollama.com/library/qwen3.5) through [Ollama](https://ollama.com).
- Fonts: Michroma and Saira, from Google Fonts (SIL Open Font License).
- The packages in [package-lock.json](package-lock.json) come from npm under their own licences.

Developed by Jude Sydell.

## License

MIT. See [LICENSE](LICENSE).
