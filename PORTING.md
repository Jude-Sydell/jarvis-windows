# Porting Jarvis to Windows

From Jarvis for Mac 1.0.3 (commit 89f400d). Written December 2026.

**Where it stands (30 December 2026):** it installs and runs on real Windows, in automatic checks on GitHub's machines: Windows Server 2025 (x64) and Windows 11 (ARM). No person has used it on a PC of their own yet, and those machines have no microphone, no sound and no real graphics card, so talking to him out loud is still untried.

## The approach

One recommendation: **keep the Node server and the page exactly as they are, put everything that belongs to Windows behind one small layer, and split that layer in two.**

1. **The core needs nothing that Windows might refuse.** Node (signed), Ollama, and Microsoft Edge in app mode as the window. The page uses its own microphone and speakers, the way it already did on a phone, and speech becomes text in Node.
2. **The helper adds what a page can't do.** `win/JarvisHelper.cs`, one C# file, compiled on the user's own PC by the compiler that is part of Windows: the drop-down tab, the shortcut, the wake phrase, sound while the window is shut.

Why:

- **Few moving parts.** No Electron, no .NET SDK, no Python, no second installer. One source file and three short scripts.
- **Easy to install.** One line in PowerShell, no administrator, no compiler to download.
- **It fails softly.** Smart App Control blocks unknown unsigned programs and has no exception for a single app. If it blocks the helper, the globe, chat, calendar, Gmail, weather, web, stocks and talking in the window should all still work.
- **It can merge back.** `platform/index.mjs` picks the layer. A Mac layer could sit beside the Windows one later, and the two versions could become one repository.

Considered and left out: *Electron* (150 MB more, and an unsigned one meets the same Smart App Control), *WebView2 with a host program* (needs an unsigned program just to show the window), *a signed native app* (the right end state, but it needs a certificate first), *WSL* (no microphone, tab or shortcuts, and hard to install).

## Every feature

"Same code" means the file is the Mac one or nearly so. *Mac-tested* means automated tests or a real run on a Mac; those automated tests also pass on Windows. *Windows-tested* means it did the real thing on the machines above.

| Feature | On Windows | State |
|---|---|---|
| Globe, clock, looks, help, welcome | Same code | Mac-tested |
| Chat, memory, old chats | Same code, through Ollama | Mac-tested with the real model. Windows-tested with a smaller one (Qwen3.5 2B): a plain question and adding an event work, but that small model doesn't always find the event again. Slow without a graphics card, see below |
| Small talk (Apple's on-device model) | The same Ollama model | Mac-tested with the real model, once |
| Weather, web lookups, stocks | Same code | Mac-tested against the real services |
| Timers, rain warnings, watching a price | Same code as Mac 1.2.0. A finished timer is said by the tab; if the helper is blocked, his open window says it | Mac-tested with the real model. Hearing it on a PC is untried |
| Calendar links | Same code | Mac-tested with made-up calendars |
| Changing the PC's calendars | Can't carry over. Windows has no calendar that a program like this can add to: the Mail and Calendar app is retired and the new Outlook has no local interface. Events you ask for are kept in Jarvis. Later: Google Calendar or Outlook sign-in | Says so |
| Gmail, reply drafts | Same code. He never sends | Tests pass; not tried with a real account here |
| Schoology, Infinite Campus | Same code, driving Chrome, Edge or Brave, found when needed in their Windows folders or the list Windows keeps of its programs | The signing in is Mac-tested with pretend pages, and untried on Windows. Windows-tested: finding Chrome in its usual folder, opening it hidden, reading a page |
| Updating himself | Same idea as the Mac (`update.mjs`), through `install.ps1` in a PowerShell of its own | Windows-tested with a pretend new version: he sees it, puts it in and keeps the data. Untried: a real download from GitHub, a new Node.js coming with it, and waiting for a quiet moment on a PC in use |
| Notifications, phone link | Same code, with Tailscale's Windows program. The address is shown as text, because the square code came from the Mac helper | Untested on Windows |
| His voice (Chatterbox Turbo, Kokoro) | Same code, on the processor only (see below) | Windows-tested without sound: the lines he made were read back correctly. Slow there, 8 to 11 seconds for a line of under 3 |
| Hearing you | Apple's recogniser becomes Moonshine base, in Node | Windows-tested on three lines spoken by Windows' own voice, all right, in well under a second once loaded. Not tried with a person or a microphone |
| Sound in the window | The page plays it | Untested on Windows |
| Sound for the tab | Helper, `SoundPlayer` | Untested |
| Spare voice while his downloads | Helper, `System.Speech`; in the window, the browser's own | The helper's is Windows-tested without sound |
| Drop-down tab | Helper, a window that never takes the keyboard | Windows-tested: comes down over another program and leaves the keyboard there. A whole conversation in it is untried |
| Shortcut | Helper, `RegisterHotKey`. **Ctrl+Alt+Space**, since Windows keeps Windows-key shortcuts and F12 for itself | Windows-tested |
| "Hey Jarvis" and words of your own | Helper, `System.Speech` listening only for those words, then checked again by Moonshine. Needs an English speech recogniser in Windows, which both test machines had | Server side Mac-tested; never heard a real voice |
| Knows your voice | Same code | Same tests as the Mac |
| Escape twice | Helper, a keyboard hook that looks only at Escape | Untested |
| Keeping awake while plugged in | Helper, `SetThreadExecutionState` | Untested |
| Choosing speakers, "be louder", telling you it is muted | Not built. Windows' own settings decide. Later: Core Audio | Says so |
| Rundown when you sign in | Not built. The Mac app knows when you sign in; the page here doesn't. "Catch me up" works | Missing |
| Seeing the screen, pilot mode | Not built, on purpose: see below | Says so |
| Photos | Can't carry over as it is: it is built on the Mac's Photos library and its labels. A Windows version would read the Pictures folder and need a labelling model of its own | Says so |

"Says so" means he tells you in a sentence, isn't given the tool, and the page hides the button.

## Pilot mode, later

The shared half is here: `hands.mjs`, with its rules about asking first, never paying and never typing passwords. Its list of places he stays out of now has the Windows names: Terminal, PowerShell, Command Prompt, Registry Editor, Task Manager, Windows Security, Credential Manager, the security pages in Settings. The half that reads the screen and presses things is not written. Code that presses buttons on someone's PC shouldn't exist until it can be compiled and tried.

The plan: UI Automation to read the window in front (with `IsPassword` to stay out of password boxes), `PrintWindow` for a picture when the words aren't enough, `SendInput` to click and type. Windows itself stops `SendInput` from reaching programs that run as administrator, which is a limit worth keeping. The tab's protocol already has the commands (`screen`, `read`, `press`, `type`, `key`, `scroll`, `openurl`, `openapp`); the helper answers `unknown` to them today.

## How it fits together

| File | What it does |
|---|---|
| `platform/index.mjs` | Picks the layer. The rest of the code asks `pc` and `pc.can` |
| `platform/win32.mjs` | Windows: starts the helper and the window, knows where programs live |
| `platform/none.mjs` | Any other computer: everything missing, nothing broken |
| `platform/missing.mjs` | The one list of "not yet" sentences |
| `hearing.mjs`, `stt.mjs` | Microphone to words |
| `win/JarvisHelper.cs` | The helper |
| `win/keep.ps1`, `win/open.ps1` | Keeps him running; opens his window |
| `install.ps1`, `uninstall.ps1` | In, updated with a way back, and out |

`platform.test.mjs` fails if any other file calls a Mac or Windows program.

## What the Windows checks cover

`.github/workflows/windows.yml` runs on every push, on both machines:

- All the tests.
- A dry run that changes nothing, then an install the way a person does it: piped into PowerShell, where script files aren't allowed to run.
- The helper compiles, Windows runs it, his window opens, and the shortcut brings the tab down. Pictures of the screen are kept for a week.
- He is stopped by force, and comes back with his tab.
- A browser is found, opened hidden, and reads a page.
- He sees a pretend new version, puts it in himself, keeps the data, and has his tab back.
- An update keeps the data. An update that is broken on purpose is undone, and the old one answers again.
- Uninstalling keeps the data, and `-All` leaves nothing behind.
- All of it again, install to uninstall, in an ordinary account without administrator rights.

Started by hand it does the big downloads instead: his own Ollama, his hearing, his voice, and a chat with a real model. The model he normally uses (7.6 GB) doesn't fit those machines' 8 GB of memory, so a smaller one stands in. That shows the way there works, not how clever or how fast he is.

What those checks found, now fixed: the installer stopped on an account where Windows had no sign-in list yet; asking for `localhost` cost Windows two seconds each time, so the scripts thought he wasn't running; and his voice took eight minutes for a sentence on a PC with no real graphics card, because Windows offers a stand-in that is about a hundred times slower than the processor. His voice now stays on the processor on Windows. A PC with a good graphics card could be faster on it, but that needs a way to tell the two apart first.

Chatting turned up four more, also fixed: a question asked while he was still reading his instructions competed with that until both ran out of time; one slow reply from Ollama made him think the model was gone for a minute; without the AI, a question about the calendar ended in an error; and events he keeps himself were left out when no calendar was connected.

The small model is also not reliable: in the last run on ARM it added an appointment, then said it couldn't see it, while x64 got it right. The same questions to his normal model on a Mac came out right six times out of six. So that check can fail on some runs without anything being broken, and his normal model still has to be tried on Windows.

**Without a graphics card he is slow.** With the small model on those machines (four slow processor cores) the first answer after starting took 2 to 3.5 minutes, because he reads about 4,000 tokens of instructions first, and later ones 12 to 33 seconds. The normal model is about two and a half times the size, so on a PC like that he would be too slow to enjoy, and might pass the ten minutes he waits. A smaller model there would be faster but less clever. Decided in December 2026: every PC gets the same model, and the README says what to expect.

## What still needs a person and a PC

1. The window: microphone permission, talking, and sound without a click first.
2. Real speech, in a real room, and how long his voice takes to answer on an ordinary PC.
3. "Hey Jarvis": how often it wakes, and how often it shouldn't. Escape twice, too: test programs can't press it, because the helper ignores keys pressed by other programs.
4. Chat with his normal model on Windows.
5. The tab over full-screen apps, on two screens, and at 150% scaling.
6. A PC with Smart App Control on: does the core really run untouched?
7. How fast he is with his normal model, with and without a graphics card.
8. Schoology and Campus sign-in, Gmail, and the Tailscale link.

## Releases

- **Signing, still to do.** The helper is unsigned. Azure Artifact Signing or SignPath (free for open source) would settle Smart App Control and most antivirus worries.
- **The order matters,** because every installed copy reads `install.ps1` on `main` to learn about new versions. Set the same version in `package.json`, `package-lock.json` and `$release` in `install.ps1` (a test compares them). Publish the release file first, and push `install.ps1` to `main` after. A copy that looks in between finds a download that is still the old version, and changes nothing.
- **Whoever can push to `main` can put code on every PC that has Jarvis.** Keep two-factor sign-in on for the GitHub account.
- **A release file.** `jarvis-windows.zip` made with `git archive`, with its `.sha256` beside it. The installer looks for both on the latest release, so an early version can't be marked as a pre-release: GitHub leaves those out of "latest". `.github/workflows/release.yml` installs the packed files before a release, and the public line after it.

## Sources

Microsoft: [.NET Framework versions in Windows](https://learn.microsoft.com/dotnet/framework/install/on-windows-and-server), [Smart App Control](https://learn.microsoft.com/windows/apps/develop/smart-app-control/overview) and its [FAQ](https://support.microsoft.com/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003), [RegisterHotKey](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-registerhotkey), [SendInput](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-sendinput), [SpeechRecognitionEngine](https://learn.microsoft.com/dotnet/api/system.speech.recognition.speechrecognitionengine), [Run and RunOnce keys](https://learn.microsoft.com/windows/win32/setupapi/run-and-runonce-registry-keys), [execution policies](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_execution_policies). Ollama: [Windows notes](https://github.com/ollama/ollama/blob/main/docs/windows.mdx). GitHub: [hosted runners](https://docs.github.com/actions/reference/runners/github-hosted-runners).

Not confirmed in official documentation: Edge's `--app` option, which is widely used but which I found no Microsoft page for.
