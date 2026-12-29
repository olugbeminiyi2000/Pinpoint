# Trying M4 by hand

What M4 added, to try in your own browser, one step at a time. Each table says where to do it (the window), what to do and what you should see. Anything that does not match is worth a comment.

## Before you start

| # | Window | Action | Expected result |
|---|---|---|---|
| 0.1 | Terminal | In Pinpoint's folder: `npm.cmd install`, then `npm.cmd run build -w @pinpointjs/widget` and `npm.cmd run build -w @pinpointjs/inbox` | Both builds end without errors |
| 0.2 | Terminal | `npm.cmd run db:up`, then `npm.cmd run server` | It ends with `Pinpoint server: http://localhost:3475 (local mode, this machine only).` |
| 0.3 | Second terminal | In `apps/sample`: `npm.cmd run dev:pinpoint` | The sample app runs at `http://localhost:3461` |
| 0.4 | Browser | Open `http://localhost:3461/?pp=1`, press the round button, choose three or four parts on different pages and comment on each (one as a Bug, one as a Question, one on words you highlight) | Each says "Sent as SAMPLE-n" |

## Steps 1 to 3: the comments page, its filters and search

| # | Window | Action | Expected result |
|---|---|---|---|
| 1.1 | Inbox | Open `http://localhost:3475/inbox` and press **Open comments** on the sample project | The comments page: filters on the left, the list in the middle, the chosen comment on the right; a number beside "Comments" |
| 1.2 | Inbox | Under Status, tick **Open**; under Kind, tick **Bug** | The list and every number change at once; the address gains the filters |
| 1.3 | Inbox | Reload the page | The same filters and the same list come back |
| 1.4 | Inbox | Under Page, choose a page | Only that page's comments; each group shows its count |
| 2.1 | Inbox | Clear the filters, then type a word from one comment in the search box | Only comments with that word, best matches first |
| 2.2 | Inbox | Search the same word with one letter wrong (for example "revnue") | The same comments are still found |
| 2.3 | Inbox | Search `kind:bug`, then `#2` | First only bugs, then only SAMPLE-2 |
| 3.1 | Inbox | Click in an empty spot, then press **J** three times, then **K** | The ring moves down the list and back up, and the right column follows |
| 3.2 | Inbox | Press **/**, then **Esc**, then **?** | The search box gets the cursor; Esc leaves it; ? opens the list of keys |
| 3.3 | Inbox | Make the window narrow (phone width), press **J**, then **Enter**, then **Back to the list** | J only moves; Enter opens the comment in the list's place; Back returns to the list |
| 3.4 | Inbox | Turn off the network in the browser's tools, reload, then turn it on | A clear message that the comments could not be read, never an address or a code; it comes back once the network is on |

## Step 4: one comment in full

| # | Window | Action | Expected result |
|---|---|---|---|
| 4.1 | Inbox | Choose a comment made with pictures | Its pictures; pressing one opens it large |
| 4.2 | Inbox | Open the tabs **Thread**, **Before it**, **Code** and **Brief** in turn | Each shows its part; the address keeps the tab, so a reload opens the same one |
| 4.3 | Inbox | Press **Claim** (or the key **C**) | It says In progress, and the thread says you claimed it |
| 4.4 | Inbox | Press **Mark fixed**, then on the fixed comment **Accept** | It goes to Fixed, then Done; each step is in the thread |
| 4.5 | Inbox | On another fixed comment press **Reopen** and write what is still not right | It goes back to waiting, with your words in the thread |
| 4.6 | Inbox | Open the same comment in a second tab and claim it there | The first tab shows the change without a reload |
| 4.7 | Inbox | Open a comment's **Brief** tab | The brief shows its first ten lines, fading out, with **Read the whole brief** under it; **Copy** takes all of it; the button opens it fully, then says Show less |
| 4.8 | Inbox | On the comment you reopened in 4.5 | Its page says **Reopened for** whoever marked it fixed |

## Step 5: the board

| # | Window | Action | Expected result |
|---|---|---|---|
| 5.1 | Inbox | Press **Board** above the list | Four columns: Waiting for someone, Being worked on, Fixed, not yet checked, Done |
| 5.2 | Inbox | Drag a waiting card into Being worked on | It moves and is claimed by you |
| 5.3 | Inbox | Open a card's menu (the three dots) and move it with the keyboard | The same move, without dragging |
| 5.4 | Inbox | Try to drag a card where no action leads (for example from Done to Being worked on) | It does not go there |
| 5.5 | Inbox | Make the window narrow | One column at a time, chosen above the board |

## Step 6: passing a comment on (a team server)

| # | Window | Action | Expected result |
|---|---|---|---|
| 6.1 | Third terminal | Stop nothing else. In PowerShell: `$env:PINPOINT_MODE="team"; $env:PINPOINT_PORT="3476"; $env:PINPOINT_PUBLIC_URL="http://localhost:3476"; $env:PINPOINT_DATABASE_URL="sqlite:$env:TEMP\pinpoint-team-try.db"; npm.cmd run server` | A setup code is printed |
| 6.2 | Inbox | Open `http://localhost:3476/inbox/setup`, set yourself up, then invite a second person as a Developer from People and join with the link in a private window | Two people on the sample project |
| 6.3 | Second terminal | Stop the sample app (Ctrl+C), then `$env:NEXT_PUBLIC_PINPOINT_SERVER="http://localhost:3476"; npm.cmd run dev:pinpoint` | The sample app runs again, now talking to the team server |
| 6.4 | Sample app | Open `http://localhost:3461/?pp=1`, press **Sign in**, sign in in the window, and send a comment | "Sent as SAMPLE-1" under your name |
| 6.5 | Inbox | On `http://localhost:3476/inbox`, choose that comment, press **Pass on**, choose the second person and write a note | The thread says it was passed on with your note; the status stays the same |
| 6.6 | Inbox | Try to pass a closed comment, or pass to yourself | The button is not offered, or a plain reason is given |
| 6.7 | Inbox | In Settings, Limits, set the most passes to 1 and pass the same comment again | Refused, saying the limit is reached |
| 6.8 | Inbox | As yourself, claim a comment and mark it fixed; then reopen it with a reason | Its page says **Reopened for** you |
| 6.9 | Inbox (private window) | As the second person, open that comment | The button says **Take over**, not Claim; pressing it moves it to In progress, and the thread says they took it over from you |
| 6.10 | Sample app | Signed in as yourself, choose a part and start a comment | Under the words: **For** (No one in particular, or a person), and the text box says "Type @ to tag someone." |
| 6.11 | Sample app | In the words type `@` and the first letters of the second person's name, then press Enter (or click the name) | Their name is written in as `@Their Name`; choose them in **For** too, or leave it, and send |
| 6.12 | Inbox | Open that comment | The thread says you made it for them and/or tagged them; its page lists **Tagged** and **Passed on to** |
| 6.13 | Sample app (private window) | As the second person, open the pins and choose **Mine** | The comment is there |
| 6.14 | Inbox (private window) | As the second person, open the projects page | The project's card says **N comments wait on you**; pressing it opens the comments with **For you** pressed and only those comments listed |
| 6.15 | Inbox (both windows) | Leave the second person's page open; as yourself, pass another comment on to them | Without a reload, their **For you** count goes up by one |
| 6.16 | Inbox | Write a reply of several lines | The box grows with the words, the keys show under it, and Ctrl+Enter sends it |
| 6.17 | Inbox (both windows) | As the second person, open a comment you are working on that was not passed on to them; then, from your window, pass it on to them | At first they can only reply and add links or images (no Mark fixed, Won't do or Pass on); once you pass it, without a reload, those buttons appear for them |
| 6.18 | Both terminals | Stop the team server and the sample app; start the sample app again with `Remove-Item Env:NEXT_PUBLIC_PINPOINT_SERVER; npm.cmd run dev:pinpoint` | Back to your local Pinpoint for steps 7 to 10 |

## Step 7: links and images on a comment

| # | Window | Action | Expected result |
|---|---|---|---|
| 7.1 | Inbox | On a comment, press **Add a link** and give `https://example.com` with a name | The link shows, and opens in a new tab |
| 7.2 | Inbox | Press **Add an image** and choose a large photo | It is added small; pressing it opens it large |
| 7.3 | Inbox | Choose a file that is not a picture | A plain message saying it is not an image |
| 7.4 | Inbox | Add extras until the count (for example "5 of 5") is full | The add buttons say no more can be added |
| 7.5 | Inbox | In Settings, Limits, set the extras to 0 | No add buttons on comments |
| 7.6 | Inbox | Set the extras back to 5 | The add buttons are back |
| 7.7 | Sample app | Start a comment; press **Add a link**, give an address and words, then **Add an image** and choose a picture | Each shows as a small tag under the words, with an x to take it away |
| 7.8 | Sample app | Send it | "Sent as SAMPLE-n"; in the inbox the comment's Links and images show both |
| 7.9 | Inbox | Open the comment's Thread tab | Two parts with small headings and counts: **Links and images** (links as cards with their site and who added them, images as square thumbnails), then **Conversation** |
| 7.10 | Inbox | Reply, then look at the Conversation | Your reply is a tinted card with Me, your name and the time; "made it", "claimed it" and "added a link: example.com" are quiet grey lines, not cards |
| 7.11 | Inbox | Pass a comment on with a note | The note is a card under your name, with "passed it on to" the person beside it |

## Step 8: pins on the page

| # | Window | Action | Expected result |
|---|---|---|---|
| 8.1 | Sample app | Open `http://localhost:3461/?pp=1` | A small pin at each commented part, coloured by where it stands; a button at the bottom right with the count |
| 8.2 | Sample app | Hover a pin, then press it | Pinpoint's own hint with the title; the panel opens on that comment with its thread and actions |
| 8.3 | Sample app | In the panel, try **Mine**, **Waiting** and **To check**, then **Show done ones** | The list and the pins follow each choice |
| 8.4 | Sample app | Untick **Pins on the page** | The pins go; the button stays |
| 8.5 | Sample app | Change a commented part's words in the code, reload | Its pin is dashed ("maybe not the right part") or listed under "Could not place" |
| 8.6 | Sample app | Make the window phone-sized and open the panel | The panel fits under half the screen; nothing goes off the side |
| 8.7 | Sample app | Leave two or three comments on parts close together, reload | Small dots on the page; those close together show as one round count. Hovering a dot grows it into its number with the title, and outlines its part |
| 8.8 | Sample app | Press a round count | The panel lists only those comments, with **Show all** to go back to every one |
| 8.9 | Sample app | Open a comment with a few replies | Made by, worked on by and passed on to as labelled rows with round marks; messages as cards under the name, other events as quiet grey lines; Claim and the other actions stay at the bottom while the thread scrolls |
| 8.10 | Sample app | Write a long reply over several lines | The reply box grows with the words; Ctrl Enter, or Reply, sends it |

## Step 9: Open in app

| # | Window | Action | Expected result |
|---|---|---|---|
| 9.1 | Inbox | Choose a comment and press **Open in app** beside its page | A new tab opens the app on that page |
| 9.2 | Sample app | Watch the new tab | The commented part is scrolled into view and flashes twice; the pins panel opens on the comment |
| 9.3 | Sample app | Look at the address | `pp_open` is gone (a reload does not open it again) |
| 9.4 | Sample app | Comment on a part inside the app's dialog, then use Open in app on it | The dialog opens by itself before the part flashes |
| 9.5 | Sample app | Comment after a step that saved something (for example a refund), then use Open in app | It stops before that step and lists it in the panel, saying why |
| 9.6 | Both | Open the same comment in the widget's panel (you) and in the inbox in another browser signed in as someone else, and reply from the inbox | Your widget panel shows the reply within about 10 seconds, with no reload; replying from the widget shows in the inbox the same way |
| 9.7 | Inbox | Leave a new comment from the sample app, then look at the inbox's home page | It appears under **Newest waiting** within 30 seconds, or at once when you come back to the window |
| 9.8 | Inbox | Look at the browser tab | Pinpoint's blue tile with the pointer, not a globe; the same on a saved comment page |
| 9.9 | Both | As Michael (Developer), open a comment you (Owner) made that he answered or marked fixed | No **Accept** or **Reopen** for him, in the inbox, on the board and in the widget's panel; he can still reply |
| 9.10 | Both | As yourself, open the same comment; then as Michael, open a comment he made himself after someone answers it | You see **Accept** and **Reopen**; on his own comment Michael sees them too |

## Step 10: light, dark and high contrast

| # | Window | Action | Expected result |
|---|---|---|---|
| 10.1 | Inbox | Open the account menu (your initials, top right) and choose **Dark** under Theme | The whole inbox turns dark at once; the menu stays open |
| 10.2 | Inbox | Reload, and open the inbox in a second tab | Dark from the first moment, with no white flash; the second tab is dark too |
| 10.3 | Inbox | Choose **Like this computer**, then change Windows to dark mode (Settings, Personalisation, Colours) | The inbox follows Windows |
| 10.4 | Sample app | Open the widget's Help (the question mark in the bar) and choose **Dark** under Colours | Pinpoint's bar and panels turn dark; the pins and the blue box on the page keep their look |
| 10.5 | Both | Turn on Windows high contrast (Settings, Accessibility, Contrast themes), then move with Tab | Everything in the system's colours; the focused and chosen things have a clear outline; the status colours remain |
| 10.6 | Inbox | Account menu, **Your colours…**, press the green colour, then **Save** | Buttons, links and chosen things turn green at once; "being worked on" stays blue |
| 10.7 | Inbox | Open **Your colours…** again and write `#ffeb3b` (a pale yellow) under **Or write it** | The light preview shows a darker yellow with "Made darker here so words on it and around it can be read" and its ratio, at least 4.5:1; the dark preview uses the yellow as it is |
| 10.8 | Sample app | Reload the sample app with the widget open | The widget's buttons use your colour, and its light or dark is the one chosen in the inbox |
| 10.9 | Sample app | In the widget's Help choose **Light**, then reload the inbox | The inbox is light too |
| 10.10 | Inbox | **Your colours…**, **Reset to default**, **Save** | Pinpoint blue again, in the inbox and, after a reload, in the widget |
| 10.11 | Inbox | **Your colours…**, pick Teal and tick **Colour the page too** | Both previews show a soft teal page behind a card; Save tints the inbox's page, cards in dark, borders and words at once; the status colours (waiting, being worked on, fixed) stay as they were |
| 10.12 | Sample app | Reload the sample app and open a comment in the widget | The widget's panel takes the same soft tint, in light and dark |
| 10.13 | Inbox | **Your colours…**, untick **Colour the page too**, **Save** | The page is Pinpoint's own again; your main colour stays on buttons and links |
