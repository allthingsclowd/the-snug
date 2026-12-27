# What carries over between Safari and the home screen app

Checked 27 December 2026, for [issue #40](https://github.com/allthingsclowd/the-snug/issues/40). iOS and iPadOS 27 are current.

**How far to trust it.** Read from pages and source code; nothing was tried on a real iPhone or iPad. Each fact is marked:
**(confirmed)** Apple or WebKit says so and the page was opened; **(second-hand)** someone else reports it;
**(inferred)** my reasoning. "WebKit source" means the main branch on that date, which can differ from what a given iPad runs.

## In short

1. The sign-in cookie is **copied once**, when the icon is added (17.2 or later). After that, Safari and the icon are separate.
2. A tapped link opens in **Safari** (or the default browser), not in the installed app.
3. Neither place should lose the sign-in through lack of use. In Safari, saved solo games can go.
4. Most iPads say they are a Mac. **Touch points** tell them apart: 5 on an iPad, 0 on a Mac.
5. Full screen is 744 to 1032 wide, upright. In a window it can be almost any size.

**So the safe order is: open the link in Safari, tap "Sit down", then add to the home screen.** If the icon is already there and
signed out, tapping a link won't help it: the link has to be pasted inside the app.

## How sign-in works now

From this repo:

- "Sit down" uses the link up and sets one cookie, `snug`: `HttpOnly`, `SameSite=Strict`, lasting 400 days
  (`apps/server/src/local/server.ts`). It is set only at that moment and never renewed.
- The manifest says `standalone`, with `start_url` and `id` both `/`.
- Solo games and small choices are in `localStorage`, not in the cookie.
- `deviceLabel` reads only the user agent, once, at "Sit down".

## 1. Are cookies and storage shared, or copied?

- **Copied once, cookies only.** From iOS and iPadOS 17.2, adding a site to the home screen copies its cookies to the new web app,
  "including the information about login state". This holds from Safari, Safari View Controller or another browser. No other local
  storage is copied (confirmed: [WebKit, Safari 17.2](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/)).
- **Separate afterwards.** WebKit says no other website data is shared after adding (same page). An engineer calls the separation
  "by design" (confirmed: [WebKit bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849), 2022).
- **Tested by others.** On iOS 18.6.2 a cookie was copied when the icon was added, not at first launch; later changes crossed in
  neither direction, and two icons for one site each had their own cookies. That test did not cover `HttpOnly` cookies
  (second-hand: [OpenPWA](https://openpwa.net/lab/behaviour/storage-isolation-and-cookie-copy/)).
- **Before 17.2** nothing was copied (inferred: WebKit presents it as new in 17.2).
- I found no Apple or WebKit statement for 26 or 27 that changes this.

**For the sign-in link:** sit down first, add the icon second, and the icon should open signed in, even while waiting for approval
(inferred: WebKit names no exception for `HttpOnly`, but try it). Added first, it stays signed out until a link is pasted in it.
Solo games don't come across.

**For the device label:** both copies carry the same token, so the server sees **one** device with one label, and removing it signs
out both (inferred from our code). A link pasted in the app instead makes a second device, probably with the same label.

## 2. Where does a link open?

- **On iPhone and iPad: in Safari or the default browser.** Reported for links from Messages on iPadOS 26.5, with no "open in web app"
  banner (second-hand: [TidBITS, May 2026](https://talk.tidbits.com/t/ipad-how-to-open-link-in-web-app-not-safari/33552)), and from
  email, SMS and Notes on iPhone (second-hand: [pwa-install issue 174](https://github.com/khmyznikov/pwa-install/issues/174)).
- **On a Mac it's different.** macOS Sequoia opens a matching link from another app in the web app, and Safari shows an "Open in web
  app" banner. WebKit announced this for Mac only (confirmed: [WebKit, Safari 18](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/)).
- I found no Apple page that says iPhone and iPad can't do it, and nothing announcing it for 27.
- **Any site can now be an app.** From 26, whatever is added opens as a web app unless "Open as Web App" is turned off, in which
  case the icon is a bookmark for the browser (confirmed: [WebKit, Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/),
  [Apple's iPad guide](https://support.apple.com/guide/ipad/open-as-web-app-ipad8f1f7a29/27/ipados/27)).

**For the sign-in link:** a tapped link signs in the browser, not an app already installed, and is used up by "Sit down". The
"Paste it here" box on the front door is the only way in for a signed-out icon, so it matters.

**For the device label:** no direct effect, but someone who does both will see two entries that look alike. The page can tell which
it is: `navigator.standalone` is true when opened from the icon (second-hand: [web.dev](https://web.dev/learn/pwa/enhancements)).

## 3. Is storage cleared after a time without use?

| | In Safari | Home screen app |
|---|---|---|
| Sign-in cookie, set by our server | Not covered by the 7-day rule | Not covered |
| `localStorage` (solo games, choices) | Deleted after 7 days of Safari use without touching the site | Exempt |

- **The rule** covers cookies made by JavaScript and all other storage a script can write. Cookies set by the server aren't on the
  list, unless sent through certain disguised third-party addresses (confirmed: [WebKit, Tracking Prevention](https://webkit.org/tracking-prevention/)).
- **The 7 days** are "seven days of Safari use" (confirmed: [WebKit, March 2020](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)),
  so days when Safari isn't opened shouldn't count (inferred).
- **Home screen apps** are exempt for their own site, and their data is kept apart from Safari's (confirmed: Tracking Prevention, above).
  A WebKit engineer says the same, server-set cookies included (confirmed: [WebKit bug 237350](https://bugs.webkit.org/show_bug.cgi?id=237350), 2022).
- **Space running out** is another matter. WebKit may delete the least recently used sites' storage when the device is short of space;
  cookies aren't under that policy (confirmed: [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), 17 and later).
- **A known complaint:** cookies reset at random in home screen apps on 17.2 to 17.4.1, still open. It concerns cookies first set to
  last and then changed to session ones, which ours isn't (second-hand: [WebKit bug 272325](https://bugs.webkit.org/show_bug.cgi?id=272325)).

**For the sign-in link:** a player who stays away for weeks should still be signed in, either way. But the cookie ends **400 days after
"Sit down" however often they play**, because we never renew it.

**For the device label:** none. It is kept on the server, so nothing on the device can clear it.

## 4. How can a page tell an iPad from a Mac?

- **iPads present themselves as a Mac** since iPadOS 13. Apple says this stops pages identifying an iPad by user agent, and advises
  testing for features instead (confirmed: [Apple, WWDC19](https://developer.apple.com/videos/play/wwdc2019/203/)).
- **Not all of them.** WebKit does not recommend the Mac version for iPad mini, nor for a view 375 wide or less where windows can't be
  resized. Those say "iPad" (confirmed, WebKit source: [WebPageProxyIOS.mm](https://github.com/WebKit/WebKit/blob/3ace108e274dd7307833eff7f67736d2f77124dc/Source/WebKit/UIProcess/ios/WebPageProxyIOS.mm#L1627-L1696)).
- **Touch points settle it.** `navigator.maxTouchPoints` is 5 on iPhone and iPad and 0 on a Mac, apart from a few sites and settings WebKit
  treats specially (confirmed, WebKit source: [Navigator.cpp](https://github.com/WebKit/WebKit/blob/3ace108e274dd7307833eff7f67736d2f77124dc/Source/WebCore/page/Navigator.cpp#L477-L488)).
- **`navigator.standalone` is not a test for an iPad.** web.dev says only iPhone and iPad have it, but WebKit now builds it for Mac too
  (confirmed, WebKit source: [PlatformEnableCocoa.h](https://github.com/WebKit/WebKit/blob/3ace108e274dd7307833eff7f67736d2f77124dc/Source/WTF/wtf/PlatformEnableCocoa.h#L694-L696)).
- The home screen app should answer as Safari does (inferred: no page says so).

**For the sign-in link:** none. Signing in doesn't depend on the device's name.

**For the device label:** most iPads are listed as "Mac" today, not only those asked for the desktop site. One more test would fix it:
"Mac" in the user agent **and** `maxTouchPoints > 1` means iPad. An iPhone asking for the desktop site would match too, so treat a
screen whose shorter side is under about 500 as an iPhone (inferred). Labels already saved won't change by themselves.

## 5. Which sizes does an iPad give a page?

Full screen, upright, in points, which are CSS pixels at normal zoom. Sideways swaps the two.

| iPad | Size |
|---|---|
| mini 8.3-inch | 744 × 1133 |
| mini 8.5-inch (late 2026) | 756 × 1158 |
| 9.7-inch, and mini 7.9-inch | 768 × 1024 |
| 10.2-inch | 810 × 1080 |
| 10.9-inch and 11-inch iPad and Air | 820 × 1180 |
| 10.5-inch Air and Pro | 834 × 1112 |
| Pro 11-inch, older / newer | 834 × 1194 / 834 × 1210 |
| Air 13-inch, Pro 12.9-inch | 1024 × 1366 |
| Pro 13-inch | 1032 × 1376 |

Source: Apple's Human Interface Guidelines, [archived June 2026](https://web.archive.org/web/20260616160055/https://developer.apple.com/tutorials/data/design/human-interface-guidelines/layout.json)
(confirmed; the table is gone from the [current page](https://developer.apple.com/design/human-interface-guidelines/layout)). The 8.5-inch mini is half
[Apple's pixel count](https://www.apple.com/ipad-mini/specs/) (inferred), and [one list](https://responsivetool.com/devices/ipad-viewport-sizes) agrees.
The page gets less height than this: the status bar takes some, and Safari's own bars take more (inferred).

- **iPadOS 26 and later: almost any size.** With Windowed Apps on, a window is resized by dragging. Two apps can sit side by side with a
  bar to drag between them, and Slide Over, from 26.2, can be resized too (confirmed: [Apple Support](https://support.apple.com/125309), September 2026).
- **The smallest window:** Apple said there is a minimum (same archived page) but I found no figure from Apple. Plan for 320 wide
  (inferred, from the older widths).
- **iPadOS 18 and earlier: set widths** in Split View and Slide Over. They include 320, 375, 438, 507, 639, 678, 694 and 981, depending
  on the iPad (second-hand, and from 2022, so newer sizes are missing: [firt.dev](https://firt.dev/notes/viewports)).

**For the sign-in link:** the join page must work at phone width on an iPad, since Messages and Safari may be side by side.

**For the device label:** never use the window's width to name the device, because a narrow window is still an iPad.
Use `screen`, not `innerWidth`.

## To try on a real iPad

1. Sit down in Safari, add the icon, open it: signed in?
2. With the icon there, tap a new link in Messages: which one opens?
3. In both, read `navigator.userAgent`, `navigator.maxTouchPoints` and `screen.width`.
4. Drag the window as small as it goes and read `innerWidth`.
