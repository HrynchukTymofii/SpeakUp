# Real-device test pass

The automated browser tests (Playwright, to be re-imported from the source repo) run WebKit and Chromium with Instagram / Facebook user agents. That catches most bugs, but not the real in-app browsers' toolbars, keyboard behaviour, storage clearing or "Open in browser" handoff. Do this pass before launch and after any change to navigation, checkout or the success page.

## Matrix

| #   | Device                | App       | How to open                                                      |
| --- | --------------------- | --------- | ---------------------------------------------------------------- |
| 1   | iPhone (iOS 17+)      | Instagram | Send the link to yourself in an Instagram DM, tap it             |
| 2   | iPhone (iOS 17+)      | Facebook  | Messenger message to yourself, or an "Only me" post              |
| 3   | iPhone (iOS 16)       | Instagram | Same; checks the "Open in Safari" fallback (no `x-safari-https`) |
| 4   | Android (Chrome 120+) | Instagram | DM                                                               |
| 5   | Android               | Facebook  | Messenger or "Only me" post                                      |
| 6   | iPhone                | Safari    | Paste the link                                                   |
| 7   | Android               | Chrome    | Paste the link                                                   |

Confirm you're in the in-app browser: a thin top bar with the site address and a **•••** menu.

Links (replace the host with the preview or production URL):

- `/?ctx=interview&debug=1` (also `work`, `presentation`, `english`)
- `/?debug=1` then **Restart** in the debug panel to run again
- `/?v=default_plan:w4` to check an experiment variant

## Checklist per row

**Opener**

- [ ] Hook and both portraits appear quickly (under ~1.5 s on 4G). No flash of a different headline with `?ctx=`.
- [ ] EU time zone only: the cookie banner shows at the bottom and doesn't cover the portraits.

**Quiz**

- [ ] Tapping an answer selects it at once and moves on; no double-advance on a fast double tap.
- [ ] The app's own back (Android back button, iOS edge swipe, Facebook's ← button) steps back one question.
- [ ] Q16 scrolls; the Continue bar stays at the bottom and doesn't jump when the toolbar hides/shows.
- [ ] Q6a search: the keyboard doesn't cover the results. Q20a "Pick a date" opens the native date picker.
- [ ] Sheets (Q11, Q14, loader questions) slide up over the screen; the page behind doesn't scroll.

**Resume**

- [ ] Close the in-app browser mid-quiz, tap the link again: resumes on the same screen (Instagram on iOS may clear storage; note if it does).
- [ ] Rotate the phone and back: nothing breaks.

**Email → result → plan**

- [ ] Email keyboard shows `@`; domain chips don't close the keyboard; the button stays visible above the keyboard.
- [ ] Result and plan scroll; the sticky button stays reachable.

**Paywall → checkout**

- [ ] The sticky "Get my plan" header appears after scrolling past the first button.
- [ ] Checkout sheet: inputs aren't hidden behind the keyboard; the page behind doesn't scroll.
- [ ] Apple Pay / Google Pay are **hidden** in Instagram/Facebook, **shown** in Safari/Chrome (once real Stripe is connected).
- [ ] 3-D Secure (test card `4000 0027 6000 3184`) stays inside the sheet.

**Success**

- [ ] In-app: "Open in Safari / Chrome" opens the real browser on the app's `/welcome` (iOS 17+, Android). If not, the two-tap instructions and "Copy link" work.
- [ ] Safari/Chrome: password form, then the app opens.

**Measurement** (with `?debug=1`, "Calls" list in the panel)

- [ ] One `Purchase` to Pixel and CAPI with the same `purchase.<id>` event id.
- [ ] EU: nothing in "Calls" before Accept; everything held appears after Accept; nothing after Decline.

Note the device, OS, app version and anything odd in the PR or a ticket.
