# Porting Jarvis to Windows

From Jarvis for Mac 1.0.3 (commit 89f400d). Written December 2026.

**Where it stands:** the shared code runs with no Mac call in it, and its tests pass on a Mac. The Windows-only parts (the helper, the installer, the uninstaller) are written and read through, and the scripts have a few text checks, but none of it has ever been compiled or run, because there was no Windows machine to do it on. Nothing here should be called working on Windows until it has run there.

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

"Same code" means the file is the Mac one or nearly so. *Mac-tested* means automated tests or a real run on a Mac.

| Feature | On Windows | State |
|---|---|---|
| Globe, clock, looks, help, welcome | Same code | Mac-tested |
| Chat, memory, old chats | Same code, through Ollama | Mac-tested with the real model |
| Small talk (Apple's on-device model) | The same Ollama model | Mac-tested with the real model, once |
| Weather, web lookups, stocks | Same code | Mac-tested against the real services |
| Calendar links | Same code | Mac-tested with made-up calendars |
| Changing the PC's calendars | Can't carry over. Windows has no calendar that a program like this can add to: the Mail and Calendar app is retired and the new Outlook has no local interface. Events you ask for are kept in Jarvis. Later: Google Calendar or Outlook sign-in | Says so |
| Gmail, reply drafts | Same code. He never sends | Tests pass; not tried with a real account here |
| Schoology, Infinite Campus | Same code, driving Chrome or Edge from their Windows folders | Untested on Windows |
| Notifications, phone link | Same code, with Tailscale's Windows program. The address is shown as text, because the square code came from the Mac helper | Untested on Windows |
| His voice (Chatterbox Turbo, Kokoro) | Same code; onnxruntime has Windows builds for x64 and ARM64 | Untested on Windows |
| Hearing you | Apple's recogniser becomes Moonshine base, in Node | The plumbing is Mac-tested with a pretend model. The real model has not been downloaded or tried |
| Sound in the window | The page plays it | Untested on Windows |
| Sound for the tab | Helper, `SoundPlayer` | Untested |
| Spare voice while his downloads | Helper, `System.Speech`; in the window, the browser's own | Untested |
| Drop-down tab | Helper, a window that never takes the keyboard | Server side Mac-tested; helper untested |
| Shortcut | Helper, `RegisterHotKey`. **Ctrl+Alt+Space**, since Windows keeps Windows-key shortcuts and F12 for itself | Helper untested |
| "Hey Jarvis" and words of your own | Helper, `System.Speech` listening only for those words, then checked again by Moonshine. Needs an English speech recogniser in Windows | Server side Mac-tested; helper untested |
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

## What to check first on a real PC

The workflow in `.github/workflows/windows.yml` does the first four by itself. The rest needs a person with a microphone.

1. The helper compiles with `csc.exe` from .NET Framework 4.8, and Windows runs it.
2. Install, update and uninstall, with data kept.
3. All tests on Windows, x64 and ARM.
4. The spare voice makes a sound file, and the tab connects.
5. The window: microphone permission, talking, sound without a click first.
6. Real speech through Moonshine: how fast, how right.
7. "Hey Jarvis": how often it wakes, and how often it shouldn't.
8. The tab over full-screen apps, on two screens, and at 150% scaling.
9. A PC with Smart App Control on: does the core really run untouched?
10. Schoology and Campus sign-in, and the Tailscale link.

## Before a release

- **Signing.** The helper is unsigned. Azure Artifact Signing or SignPath (free for open source) would settle Smart App Control and most antivirus worries.
- **A release file.** `jarvis-windows.zip` made with `git archive`, with its `.sha256` beside it. The installer looks for both on the latest release.

## Sources

Microsoft: [.NET Framework versions in Windows](https://learn.microsoft.com/dotnet/framework/install/on-windows-and-server), [Smart App Control](https://learn.microsoft.com/windows/apps/develop/smart-app-control/overview) and its [FAQ](https://support.microsoft.com/windows/smart-app-control-frequently-asked-questions-285ea03d-fa88-4d56-882e-6698afdb7003), [RegisterHotKey](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-registerhotkey), [SendInput](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-sendinput), [SpeechRecognitionEngine](https://learn.microsoft.com/dotnet/api/system.speech.recognition.speechrecognitionengine), [Run and RunOnce keys](https://learn.microsoft.com/windows/win32/setupapi/run-and-runonce-registry-keys), [execution policies](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_execution_policies). Ollama: [Windows notes](https://github.com/ollama/ollama/blob/main/docs/windows.mdx). GitHub: [hosted runners](https://docs.github.com/actions/reference/runners/github-hosted-runners).

Not confirmed in official documentation: Edge's `--app` option, which is widely used but which I found no Microsoft page for.
