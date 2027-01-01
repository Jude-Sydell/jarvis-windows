# Jarvis for Windows

A personal assistant that lives on your PC. A globe of dots in the middle of the screen, a 24-hour clock, and lines out to what matters today: classes, deadlines, email that needs you, your calendar, grades, stocks. Click the globe to chat, or double-click it to talk.

The AI, the voice and your data stay on your own PC. No account and no subscription.

> **Early work.** This is a port of [Jarvis for Mac](https://github.com/Jude-Sydell/jarvis). It installs and runs in automatic checks on Windows, but **nobody has used it on a PC of their own yet**, and talking to him out loud is untried. Expect rough edges, and please [say what broke](https://github.com/Jude-Sydell/jarvis-windows/issues). [PORTING.md](PORTING.md) says what is done, what is tested and what is missing.

## What he does

- **Your day at a glance.** Any calendar link, Gmail and a stock watchlist, all on one globe. If your school uses them, Schoology assignments and Infinite Campus grades too.
- **Talks back.** Ask "what's due this week?", "add study time tomorrow at 4", "will it rain tomorrow in Portland, Maine?".
- **Looks things up.** News, scores, opening hours, prices.
- **Drafts email replies.** Important email that clearly needs an answer gets a draft in your Gmail Drafts. He never sends.
- **Remembers.** "Remember Maya's birthday is March 3."
- **Timers.** "Ten minutes for the pasta." A ring around the globe runs down with it, and he says when it's done. Ask how long is left, add time, or run several at once.
- **Warns you before it rains.** Say "warn me before it rains" once, and he gives you up to an hour and a half's notice.
- **Waits for a price.** "Tell me when the Sony WH-1000XM5 drops below $200." He checks the stores that let him read their prices four times a day, and works for stocks too. He never buys anything.
- **On your phone.** A private, password-protected link with a home-screen app and notifications (optional, through Tailscale).
- **Yours to style.** Palettes, globes, clocks, lettering, saved looks, what he calls you, how fast he talks and how much he says.
- **Keeps himself up to date.** New versions go in by themselves while you aren't using him, and your data stays.

With the helper, which the installer builds on your PC from [its source](win/JarvisHelper.cs):

- **The drop-down tab.** Press **Ctrl+Alt+Space** in any app and he listens.
- **"Hey Jarvis"**, or words of your own, and he can learn to wake only for your voice.
- **Emergency stop.** Escape twice, anywhere.

Not on Windows yet: seeing your screen and using your apps (pilot mode), photos, and changing the calendars in other apps. He says so if you ask.

## What you need

- Windows 11, or Windows 10 version 22H2. 16 GB of memory is recommended.
- A graphics card is recommended for the AI. Without one, answers can take minutes, and the first one after starting takes longest.
- About 12 GB of free space, or 18 if Ollama isn't on the PC yet.
- Only if you want to sign in to Schoology or Infinite Campus: Google Chrome, Microsoft Edge or Brave. Windows usually comes with Edge.

## Install

Open the Start menu, type **PowerShell**, press **Enter**, paste this line and press **Enter**:

```powershell
irm https://raw.githubusercontent.com/Jude-Sydell/jarvis-windows/main/install.ps1 | iex
```

It asks no questions and needs no administrator. To read it first, open [install.ps1](install.ps1).

His voice and hearing (about 800 MB) and then the AI (Qwen3.5 9B, about 7.6 GB) keep downloading in the background, with a line at the bottom of his window showing how far along they are.

### The welcome

Jarvis opens by himself with four quick steps. You can skip any of them, or all of them:

1. **Your name**, which is what he calls you.
2. **How he looks:** colors, the globe, and how much he says.
3. **What to connect:** a calendar link, and Schoology or Infinite Campus only if you use them. If you aren't in school, press Skip.
4. **How he works:** the few things worth knowing, which are also below.

To see it again, open **Help**, then **Setting up**, and press **Go through setup again**. Everything in it can be changed later in **Look** and **Sources**.

### The basics

| To do this | Do this |
|---|---|
| Type to him | Click the globe |
| Talk to him | Double-click the globe, or say **"Hey Jarvis"** (needs the helper) |
| Call him from any app | Press **Ctrl+Alt+Space** (needs the helper) |
| Stop him at once | Press **Escape twice**, anywhere (needs the helper) |
| Finish | Say **"that's all"** |

Letting him take over the mouse and keyboard isn't on Windows yet. That is only in [Jarvis for Mac](https://github.com/Jude-Sydell/jarvis).

### Updates

From version 0.2.0 on, Jarvis updates himself. A few times a day he checks this repository for a new version. When there is one, he waits until you haven't used him for ten minutes, downloads it, checks it, and restarts. Your settings, sign-ins, chats, memory and connections stay as they are. If the new version doesn't start, the old one is put back.

**If you have version 0.1.0, paste the install line one more time.** That version can't update itself. Nothing you set up is lost.

To see which version you have, update right away, or turn this off, open **Help**, then **Updates**. Pasting the install line again also still works.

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

Open **Sources** on the globe. All of these are optional, and what you enter stays in the data folder on your PC.

| Source | What to do |
|---|---|
| **Calendar** | Paste an iCal link. In Google Calendar settings, pick your calendar and copy the "Secret address in iCal format". A link can only be read, so events you add by asking are kept in Jarvis. |
| **Gmail** | Turn on 2-Step Verification, make an [app password](https://myaccount.google.com/apppasswords), and enter your address and that password. He reads mail and saves drafts. He never sends. |
| **Phone** | Follow the steps to install Tailscale and set a password. |
| **Schoology**, **Infinite Campus** | Only if your school uses them. See below. |

### School sites

**Schoology.** Jarvis needs your school's own Schoology address, because the general Schoology page often doesn't accept district logins. To find it, sign in the way you do at school and look at the address bar: it is something like `https://yourschool.schoology.com`, or `https://app.schoology.com` if your school has none of its own. Add it under Sources, Schoology, then press **Sign in** and sign in once in the window that opens. Your password isn't saved. If your school starts from another page, such as ClassLink or Clever, go to that page in the same window and open Schoology from there.

**If it asks you to change your password,** don't. It usually means that isn't your school's sign-in page. Close the window and check the address. If it keeps happening, skip signing in: in Schoology, open your calendar, copy its iCal link, and paste it under Sources, Schoology. Due dates work the same way; he just can't see what you already turned in.

**Infinite Campus.** Add the address and the district code under Sources, then sign in once. The district code is the word after `/portal/students/` in the sign-in address. You can also paste that whole address, and he finds the code in it.

## Privacy

After the downloads, Jarvis goes online only for what you connected, for what you ask him to look up, and to see if there is a new version of him here on GitHub. The version check sends nothing about you or your PC, and you can turn it off. For news, scores and prices he sends a few search words to DuckDuckGo; for a forecast he sends the name of the town to Open-Meteo. With rain warnings on, he sends that town's location there every 20 minutes. For a price you asked him to watch, he opens those store pages again four times a day. The microphone is only turned into words on your PC. The helper talks to Jarvis on your PC and nothing else, never reads your screen, and never presses a key for you.

## If something goes wrong

- **"I couldn't find Google Chrome, Microsoft Edge or Brave":** one of them is only needed to sign in to Schoology or Infinite Campus. Install one, then press **Sign in** again. Jarvis doesn't have to be restarted.
- **Schoology asks for a new password:** see [School sites](#school-sites). You don't have to change it.
- **An update didn't work:** he goes back to the version you had and tries again the next day, three times at most. The reason is in `%LOCALAPPDATA%\Jarvis\data\update.log`. Pasting the install line again also works.
- **A download is stuck:** read the line at the bottom of his window, check your internet and free space, and press **Try again**.
- **He doesn't answer at all:** open him from the Start menu, which also starts him. His log is `%LOCALAPPDATA%\Jarvis\data\jarvis.log`.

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

This copy doesn't update itself; use `git pull` and `npm ci --ignore-scripts`. The tests make no sound and need no Windows. Without the helper Jarvis runs at http://localhost:4477 in any browser. What belongs to Windows is in `platform/` and `win/`; nothing else may call it, and a test checks that.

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
