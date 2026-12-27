# Cozy Claude ❄️🌧️🌸

**A cozy makeover for Claude Code: pixel-art weather, soft sounds, a little critter, and a handy bar for your day.**

Makes Claude Code cozy: pixel-art backgrounds that match your real weather, a little Claude critter, soft background sounds, and handy Today, To-do, Prompts, Notes and Commands tabs. It works right after you install it. There's nothing to set up.

> Cozy Claude is an unofficial, fan-made mod. It isn't made by or affiliated with Anthropic.

## Install (1 minute, no GitHub account needed)

The current version is **1.2**.

1. **[Click here to download Cozy Claude](https://github.com/barleybeans/cozy-claude/releases/latest/download/cozy-claude.plugin)**. If your browser asks, click **Keep**.
2. Open the Claude desktop app. Click **Plugins** on the left side, then **Add**, then **Upload plugin**.
3. Pick **cozy-claude.plugin** from your **Downloads** folder. Don't unzip or rename it.

Needs Claude Code **2.1.358 or newer** (the version tested). Older versions may not load the mod at all.

<details>
<summary>Other ways to install (for Claude Code in a terminal)</summary>

At the Claude prompt, type this, then press `y` and Enter when it asks:

```
/plugin install cozy-claude --marketplace barleybeans/cozy-claude
```

Or from a shell:

```bash
claude plugin install cozy-claude --marketplace barleybeans/cozy-claude
```

Installed this way, it can update itself, but you have to turn that on first ([how](#update-to-a-new-version)).
</details>

That's it. Look for the **Today · To-do · Prompts · Notes · Commands · Mods** bar above your message box. Don't see it? Start a new chat. A chat that was already open may not show it until you quit Claude and open it again.

**What happens the first time**
- Your weather is looked up for your area, so the scene matches outside within a minute.
- **On a Mac**, it asks whether Claude can see your calendar. **Allow** fills the Today tab; **Don't Allow** is fine too, and you can paste a calendar link instead.
- Sounds stay off until you allow them once ([how](#how-to)).

## Where it works

| | Mac | Windows | iPhone / iPad |
| --- | --- | --- | --- |
| Claude desktop app (Code tab) | ✅ Everything | ✅ Everything except reading the Calendar app (paste a calendar link instead) | — |
| Claude Code in a terminal | Tabs bar only | Tabs bar only | — |
| Install the mod | ✅ | ✅ | ❌ Mods install on a computer, not on a phone or tablet |

You need the Claude desktop app (or Claude Code) signed in to your own Claude account. Nothing else to install.

## What you get

**Backgrounds**
- 8 pixel-art scenes: winter, spring, summer, fall, forest, aquarium, stars and rain, each with its own small animations
- They follow the real weather near you: real rain or snow falls on screen, clouds gray the sky, and night looks like night
- **Your own picture as a background:** Claude turns any photo into pixel art, then adds sounds and little animations that fit it, like a crackling, flickering campfire or glints on a lake

**Sound**
- A soft background sound for each scene, like pattering rain, a cold breeze or summer cicadas. Choose Quiet, Medium or Loud ([how to turn it on](#how-to))
- A little beep when Claude finishes a reply

**The bar above your message box**
- **Today:** your calendar in the bar. The bar shows what's next, like "Biology in 25 min", and the tab lists today's events and what's due. Works on any computer: paste your calendar's private link (Google, Outlook or iCloud). On a Mac it also reads the Calendar app by itself. Your events and links stay on your computer
- **Today's three:** at the top of Today. Pick up to three things you want to make a little progress on each day (a project, a skill, a hobby), with one tiny step for each, like "10 min guitar". Add a morning habit, a wake-up time and a reward if you want. Kind streaks ("3 days in a row"), free time between your events, and gentle reminders you can turn off. Claude sets it all up with you in the chat
- **To-do** with due dates: type "essay friday" or "quiz tomorrow", and the soonest tasks go to the top
- **Prompts:** one-click prompts you use a lot, like "Quiz me on this"
- **Notes:** a scratchpad that's the same in every chat
- **Commands:** every slash command, like `/compact`. Click one to see what it does. A second page keeps the ones you pinned and the ones you used last
- **Mods:** change all of it in one place

**The critter**
- A pixel Claude that waves, blinks and marches while Claude works
- Click it to tuck the bar away. It then peeks over the corner of your message box, and you click it again to bring the bar back

**Easy on your eyes**
- **Tint behind the chat:** from None (your background shows as it is) through Faint, Light, Normal and Strong to Full, the most solid, so words are easier to read. **Still** stops the background's motion
- **Bigger text:** Larger or Largest text in the chat

**Chat extras**
- **Themes:** Match Claude, Light, Dark, or a color: Orange, Red, Pink, Purple, Blue or Green. A color theme tints Claude's whole chat in that color (the page, panels, menus, buttons and links, the glass over your background, which the sidebar and top bar show too), outlines your message bubbles with a soft glow (turn it off with **Message glow** on the Chat page), and colors the bar. Light or dark still follows Claude's setting
- Your messages in a speech bubble with a thin outline
- An **Answer** line that marks where Claude's final answer starts, with a button that reads just that part aloud
- **Retro mode:** green computer text that types itself out

## How to

**Open the menu:** click **Mods** in the bar above your message box. It has five pages:
- **Look:** pick a background, turn weather matching on or off, or type your city
- **Sound:** turn sounds on or off and pick Quiet, Medium or Loud
- **Chat:** pick a theme, and turn the message glow and the Answer line on or off
- **Eyes:** how much tint is behind the chat, whether the background moves, and text size
- **Tabs & extras:** show or hide tabs, the critter and retro mode

**Hear the background sounds:** sounds don't start by themselves; Claude needs you to allow them once.
1. Open **Mods → Sound** and make sure it says **On**.
2. Look for a small **speaker icon** near the top of the chat window, by the chat's name. Click it. A speaker with a line through it means sound is off.
3. Still quiet? Check your computer's volume, then look at the line under the buttons on **Mods → Sound**. It says what's wrong.

**Add a to-do:** click **To-do**, type a task, and press Enter. Add a day to give it a due date: "essay friday", "quiz tomorrow", "lab 1/15". You can also ask Claude: "add these as to-dos".

**Get help with a to-do:** click **Ask Claude** next to it. Claude gets the task and the rest of today's schedule, and plans it in small steps around your free time.

**Set up Today's three:** click **Today**, then **Set up with Claude**. A message appears in your chat box: press Enter. Claude asks a few quick questions (what you want to work on, a morning habit, a reward, how much reminding you'd like), sets it all up, and explains how it works. To change it later, just ask Claude, like "change Guitar to Drawing" or "plan tomorrow with me".
- Each day, type one tiny step in each box and click ○ when it's done. **Plan tomorrow** lets you pick tomorrow's in the evening.
- **Reminders** (in **Settings** at the top of Today's three): **Gentle** opens Today the first time you open Claude each day, and reminds you in the evening if tomorrow isn't picked. **Nagbot** also checks in at 11 AM, 2 PM and 5 PM, a little firmer each time, until you've done one step. **Off** is quiet.
- **Morning email (optional):** if you've connected Gmail to Claude, Claude can also set up a short email each morning with your three, your calendar and your free time. It's a scheduled task in the Claude app, so it only runs while Claude is open and your computer is awake.

**See your calendar:** click **Today**.
- **Any computer (Windows too):** paste your calendar's private link into the box at the bottom of **Today** and press Enter. Where to find it:
  - **Google Calendar** (on the website): Settings → click your calendar under "Settings for my calendars" → copy **Secret address in iCal format**
  - **Outlook**: Settings → Calendar → Shared calendars → Publish a calendar → copy the **ICS** link
  - **iCloud**: in the Calendar app, share the calendar as a **Public Calendar** and copy the link
- Keep the link private: anyone who has it can see that calendar. Cozy Claude stores it only on your computer and shows just the website's name.
- **On a Mac**, Today also reads the Calendar app. To leave a calendar out, click **Calendars on this Mac** at the bottom of **Today** and turn it **Off**. The first time, your Mac asks whether Claude can see your calendar: click **Allow**. If you clicked Don't Allow, open System Settings → Privacy & Security → Calendars and turn on Claude.

**Use a saved prompt:** click **Prompts**, then click one. It goes into your message box so you can add to it before sending.

**Find and use a command:** click **Commands**. **All commands** lists every one. Click a name to see what it does, then click **Use it** to put it in your message box, and press Enter to run it.

**Pin a command:** on **Commands → Pinned & recent**, the commands you've used show up under **Recent**. Click **Pin** next to one to keep it at the top. `/cozy`, which opens the Mods menu, starts out pinned. Click **Unpin** to take one off.

**Hide the bar:** click the critter at the right end of the bar. To bring it back, click the critter peeking over the top-right corner of your message box.

**Make a background from your own picture:**
1. Open **Mods → Look** and click **Choose a picture…**.
2. Pick a photo in the window that opens.
3. Wait about half a minute. Your picture appears behind the chat, with its own sounds and animations. It gets a short name like **Snow 1** or **Beach 2** on **Mods → Look**, and a new picture replaces it.

Feels too close? Under the backgrounds, click **Zoom out** or **Zoom out more** to see all of it, with its edge colors filling the space around it.

Or paste a picture into the message box, type `background`, and press Enter.

**Pick a different background:** on **Mods → Look**, click any background. With **Match my weather** on, the real weather is laid over the one you pick. Clicking the background that's already on turns it off, which leaves a plain dark screen: click any background to bring one back.

**Something looks wrong?** Start a new chat. If that doesn't fix it, quit Claude and open it again.

**Bar missing after reopening Claude?** Your to-dos and notes are still saved. Send a message or start a new chat, and the bar comes back.

## Good to know

- To guess your weather, it looks up your rough area (city level) from your internet connection, using get.geojs.io and open-meteo.com. To turn that off, or to type your city yourself, go to **Mods → Look**.
- When you make a background from a picture, the picture goes to Claude once so it can choose sounds and animations. That uses a little of your own Claude usage. The pixel art itself is made on your computer.
- Calendar events are read on your computer. They're only sent to Claude if you click **Ask Claude** on the Today tab: that puts up to 8 event titles and times in your message box, and they go to Claude only when you press Enter. No accounts, no tracking, nothing for the mod's maker to see.
- Your to-dos, notes, settings and background picture stay on your own computer.

## Update to a new version

Cozy Claude doesn't update by itself unless you set it up to. See what's new on the [Releases page](https://github.com/barleybeans/cozy-claude/releases).

**Installed from the download (Claude desktop app):** the copy you uploaded stays the same until you upload a new one.
1. **[Download the newest version](https://github.com/barleybeans/cozy-claude/releases/latest/download/cozy-claude.plugin)**. Same link as before.
2. In the Claude desktop app, click **Plugins** on the left side, find **cozy-claude**, and remove it.
3. Click **Add**, then **Upload plugin**, and pick the new **cozy-claude.plugin** from your **Downloads** folder.
4. Start a new chat.

Your to-dos, notes and settings stay put.

**Installed in a terminal:** update any time from a shell:

```bash
claude plugin update cozy-claude
```

Then start a new chat, or type `/reload-plugins`.

To get new versions by themselves, turn on auto-update once: type `/plugin` at the Claude prompt, open the **Marketplaces** tab, pick **cozy-claude**, and turn on auto-update. A new version then arrives within a few minutes after you start Claude. A chat that was already open shows it after `/reload-plugins`.

## Remove it

Changed your mind? Removing Cozy Claude takes a few seconds, and the normal Claude look comes right back.

**In the Claude desktop app:** click **Plugins** on the left side, find **cozy-claude**, and remove it.

**In a terminal:** type this at the Claude prompt:

```
/plugin uninstall cozy-claude
```

Or from a shell:

```bash
claude plugin uninstall cozy-claude
```

Then start a new chat, or type `/reload-plugins`. The background, bar, critter and sounds are gone.

To also forget where you installed it from: `/plugin marketplace remove cozy-claude`.

**Just want a break instead?** Turn it off without removing it: `/plugin disable cozy-claude`, and later `/plugin enable cozy-claude`. Your to-dos and notes stay put.

**Delete your saved stuff too (optional):** removing the mod keeps your to-dos, notes, saved prompts, calendar links and settings, in case you come back. They are small files whose names start with `cozy-claude` in the `.claude` folder in your home folder, plus a leftover file and empty folder in `.claude/plugins`. To delete them:

- **Mac:** in the Terminal app, run:

  ```bash
  rm ~/.claude/cozy-claude*
  rm -f ~/.claude/plugins/store/cozy-claude*
  rmdir ~/.claude/plugins/data/cozy-claude 2>/dev/null
  ```

- **Windows:** in PowerShell, run:

  ```powershell
  Remove-Item "$HOME\.claude\cozy-claude*"
  Remove-Item "$HOME\.claude\plugins\store\cozy-claude*", "$HOME\.claude\plugins\data\cozy-claude" -Recurse -ErrorAction SilentlyContinue
  ```

Pasted calendar links are in those files too, so delete them if you're passing the computer on to someone else.

## Feedback and problems

Found a bug or have an idea? [Open an issue](https://github.com/barleybeans/cozy-claude/issues). A screenshot and whether you're on Mac or Windows helps a lot.

## License

MIT. See [LICENSE](LICENSE). You're welcome to use, change and share it.

`hooks/make-colors.js` comes from Claude Code's mod kit, which is made to be copied into mods like this one.
