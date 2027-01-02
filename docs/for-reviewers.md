# Commenting on the app

> **For:** reviewers, and anyone who leaves comments. **Where:** on the app itself, in the browser, wherever it runs: on your computer or on the team's demo site. **You need:** Pinpoint set up for the app (the [Quickstart](standalone.md), or your team's setup), and on a team server, an account from an invitation.

## Start a review

Sign in to your team's Pinpoint inbox, choose your project and press **Start Review**. The application opens in a new tab with a round Pinpoint button in the bottom right corner. Pinpoint already knows who you are. The application may still ask you to sign in to its own account.

Keep using that tab as you move through the site. Press **End Review** to reload the page without Pinpoint. Your inbox stays open. After eight hours, start a fresh review from the inbox.

If the tab fails to open, allow new tabs from Pinpoint. If the review link expires, press **Start Review** again.

## Choose what you mean

Press the round button (or `Alt+C`): comment mode is on and the bar opens across the bottom of the screen.

- **A part of the page.** Move the mouse: the part under it gets a blue outline and its name in plain words ("Card: Revenue", "Button: Save"). Click to choose it. Choosing a button does not press it, and an open menu or dialog stays open.
- **Bigger or smaller.** With a part chosen, `Arrow up` takes the whole thing around it ("the whole card"), `Arrow down` goes back inside, `Arrow left` and `Arrow right` move to the parts beside it.
- **Some words.** Select the words with the mouse, then press **Comment** on the small chip that appears.
- **An area.** Drag a box: part of a chart, or an empty space where something is missing.
- **Something that goes away by itself**, such as a tooltip, a menu that opens on hover, or a message that fades: press `F` (or the bar's pause button) to freeze the page, move onto it and choose it. Press `F` again to let the page go.
- **To use the page itself**, for example to open a menu before commenting on it, press `Alt+C`: comment mode stops; press it again to start.
- `Esc` lets go of what is chosen; with nothing chosen, `Esc` stops comment mode.

## Write the comment

Right-click what you chose and pick what the comment is: **Change**, **Bug**, **Question** or **Note** (or press `Enter` for a Change). The form opens beside it:

- **Title**, optional: one short line that names it in lists.
- **What you want**, in your own words.
- **Include the whole screen**, on by default. A close-up of what you chose is always included.
- On a team server: **For**, to make it for one person, and `@` in the words to tag someone.

Press **Send**. Pinpoint says `Sent as SHOP-12` and you can carry on at once: it sends in the background and tries again if the network drops. Everything else is saved with it for the developer: the page and its state, the app's version, and where in the code the part comes from.

## See the comments on a page

Press **Pins** in the bar. Each comment shows as a small dot on its part, coloured by where it stands; hover one to see its number and title. Dots close together become one round count. Pressing a dot opens the comment in a side panel: its thread, a reply box, and the actions you may take. The panel's filters show all comments, yours, the ones waiting on you, or the fixes for you to check. A comment whose part has changed too much to be found is listed under **Could not place**, with its close-up.

## Check a fix

The bar's count shows the open comments on the page and the fixes waiting for your check. When a fix is live where you made the comment, open it (from its pin, or with **Open in app** in the inbox, which opens the page on that exact part, outlined), then:

- **Accept** it, which closes it; or
- **Reopen** it, saying what is still not right. It goes back to whoever worked on it.

A question is answered in its thread; accept the answer to close it.

## Keys

| Key | Does |
|---|---|
| `Alt+C` | Comment mode on or off; also, while on, to use the page for a moment |
| Arrows | With a part chosen: bigger, smaller, the parts beside it |
| `Enter` | Comment on what is chosen, as a Change |
| `F` | Freeze the page, and let it go |
| `Esc` | Let go of what is chosen, then stop comment mode |

**Help** in the bar shows every way to choose and comment, and turns the tips in the bar on or off.
