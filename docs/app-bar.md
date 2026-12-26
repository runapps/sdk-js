# The app bar and its lights

While someone is signed in, every app has the **app bar**: a slim bar with three dots at the middle of one edge of the page. The SDK puts it there; an app writes no code for it and cannot turn it off. It opens a small window with the user's favourite apps, apps that go with yours, and their account.

The three dots are indicator lights. This page says what they show, so that you know what your users see while your app works.

## The three lights

In order, left to right (top to bottom when the bar is on a side):

| Light | Lit by |
| --- | --- |
| **AI** | Calls your app makes through the SDK to models and platform tools: chat, images, video, speech, transcription, embeddings, realtime, `client.tools`. |
| **Files** | Files read, saved, moved, copied or deleted through `client.files`, `client.drive` and a team's `files`. Listings and `stat` are not counted. |
| **Sync** | [RunApps Sync](../README.md#sync) and the network under it. In an app that does not sync it shows the network alone. |

All three use the same colours:

| Colour | Meaning |
| --- | --- |
| Dark | Nothing going on. |
| Blue, breathing | Work in hand: a call in flight, a file on its way, changes being sent. |
| Green, for a moment | Just done: a call answered, a file saved, a sync that moved something. Reading a file does not turn the light green. |
| Amber | Waiting, nothing lost: offline, or the sync is trying again. |
| Red, for half a minute | Failed: a call or a file operation ended with an error. A file that is not there (404) is an answer, not a failure. |

## The edge

The bar's edge turns amber, breathing slowly, only when something waits for the user:

- a call was refused for want of balance (402) — until a call of that kind goes through, or the user follows *Top up*;
- a [durable run](../README.md#durable-runs) of your app waits for them (an event, or a pause);
- files another app sent with `client.apps.send` were put off and not taken yet.

Opening the bar shows a notice on top that says which, with one button: top up, view the run, receive the files.

## What the window says

Above its foot the window names the three lights with what each says now, for example *AI Working · Files Saved · Sync Synced*. A click on one opens its figures in the account panel:

- **AI**: the calls in flight, the last few with their time and cost, and the page's totals;
- **Files**: the last files read and saved, by name, and which failed;
- **Sync**: the network, pending changes and the last sync.

That is where a user learns the lights; there is no separate help.

## In a full screen

The bar stays as it is while the user types or draws: it is small, and that is when the lights have something to show. Only in a full screen (a video, a slide show) is it a line of 3 px, until the pointer comes near or a finger taps it.

The line has no room for three lights: it takes the colour of the most pressing one (red, then amber, then blue, then green).

Someone whose system asks for reduced motion sees steady colours, nothing breathing.

## What your app should know

- **The bar never signs anybody in.** It is only there while someone is signed in, and what it asks the platform (the user's favourites, the side it sits on) goes with the token the page already holds. If that sign-in has ended, the bar's request simply fails; the user is sent to sign in only by a call your app makes.
- **Nothing to call.** The lights read the SDK's own event bus. Work done through the SDK shows; a `fetch` of your own does not.
- **A long job lights the bar only while it is being asked for.** A video or another async job turns the AI light blue while it is submitted and at each status request, not for the minutes it runs on the server. Show that progress in your own page.
- **Sync traffic is the third light's**, never the second: the files the sync engine reads and writes are not counted as file work.
- **Errors of your page are not shown.** An uncaught error in your code does not colour the bar; *Report a problem* in the account panel is marked instead.
- **Position.** The bar is 46 px long and 9 px deep and sits at the top until the user moves it, which then holds in all their apps. If your app keeps something at that spot, start it elsewhere: `new RunApps({ project, dockPosition: "bottom" })` (`"top"`, `"bottom"`, `"left"` or `"right"`).
