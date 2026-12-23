| Rule | What it means for this app | Design consequence |
|---|---|---|
| **18 rating.** Apple rates frequent simulated gambling 18+ (confirmed). PEGI, which Google Play uses, rates casino-style games 18 (excerpt) | One chip-poker or pontoon table makes the whole app 18 | Store apps carry family games only, with no chips or betting |
| **Individual accounts.** Apple refuses simulated gambling from individuals (from notices quoted by developers) | Chip games will probably be refused on iPhone at any rating | Put poker, pontoon and brag on the web version |
| **UK Online Safety Act.** Private and tiny services are covered (excerpt) | Removing free text cuts the risk but may not take the app out of scope (not confirmed) | No player chat or voice; do the short assessments anyway |
| **Voice.** Identifying a speaker by voice uses biometric special-category data (excerpt) | Needs explicit consent and an impact assessment | Each phone is its owner's microphone; no voiceprints |
| **Donations.** Outside the US, Apple bars links to other payment methods without a special permission, or "entitlement" (confirmed) | A "Donate" link in the app will probably be rejected | Donations on the website only |
| **Hidden modes.** Apple bars [hidden or undocumented features](https://developer.apple.com/news/?id=92th7e5i) (2.5.19, 16 Oct 2026; confirmed) | A secret adults mode risks removal and loss of the account | Rude dealer on the web, or shown openly with a higher rating |
| **Wrapped websites.** Apple wants more than a [repackaged site](https://developer.apple.com/app-store/review/guidelines/) (4.2, confirmed) | Capacitor itself is not the problem | Bundle the game; add offline solo play, turn notifications, haptics, share-sheet invites |
| **Google testing.** [12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465) before public release, for personal accounts created since 13 Nov 2023 (excerpt) | [Internal testing](https://support.google.com/googleplay/android-developer/answer/9845334), up to 100 people, does not need this | Keep the family pilot on internal testing |
| **Android verification.** [Worldwide in 2027](https://developer.android.com/developer-verification), after four non-European countries on 30 Sept 2026 (confirmed) | Affects apps installed outside Play; no UK or Irish date | Use Play, or Google's [free 50-device account](https://developer.android.com/developer-verification/guides/limited-distribution) |
| **Gambling law.** Needs a prize of money or money's worth (excerpt) | Free chips with no prize need no licence | Never record real stakes or debts; no entry fees or prizes |
| **EU representative.** GDPR Article 27 (excerpt) | Likely needed once Irish users play regularly | Appoint someone in Ireland in writing |
| **EU AI Act Article 50.** Applies since 2 Aug 2026 (excerpt) | The dealer must disclose that it is AI | Say it and show it before each player's first interaction |
| **Account deletion.** Required by [Apple](https://developer.apple.com/app-store/review/guidelines/) (confirmed) and [Google](https://support.google.com/googleplay/android-developer/answer/13327111) (excerpt) | Applies as soon as accounts exist | Delete in the app and on the web; allow guest play |

**Key.** *Confirmed*: I opened the primary page. *Excerpt*: a primary source I could read only through search extracts, because this session's network blocks the site; check the wording before relying on it. *Not confirmed*: a secondary source, or none found. The last two columns, and anything marked "my view", are my inference.

**Recommended shape (my view).** Put Twenty-Five, whist, shithead, Go Fish and the clean dealer in both stores. Keep poker, pontoon, brag and the rude dealer on the web version. Remove them from the store builds completely, and do not link to them from the apps.

## 1. Does chip poker force an 18 rating? Yes, on both stores (Q1–3)
- **Apple (confirmed):** [frequent simulated gambling is 18+, infrequent 13+](https://developer.apple.com/help/app-store-connect/reference/age-ratings-values-and-definitions/). "Frequent" is undefined, but a headline poker game is hard to call infrequent (my view).
- **Google (excerpt):** since 2020, PEGI gives [18](https://pegi.info/what-do-the-labels-mean) to games "normally carried out in casinos or gambling halls". Google's [help page](https://support.google.com/googleplay/answer/6209544) still says PEGI 12, but live UK poker listings show 18.
- **UK and Ireland:** PEGI has no legal force for online games in [the UK](https://gamesratingauthority.org.uk/RatingBoard/ratings) or [Ireland](https://www.oireachtas.ie/en/debates/question/2021-12-16/494/) (excerpt). The stores enforce ratings instead. Play [blocks known minors](https://developer.android.com/distribute/age-appropriate-experiences/regional-protections) from 18-rated apps in both countries (confirmed). Apple makes UK users [prove they are adults](https://support.apple.com/en-gb/126788) before downloading one; Ireland is not on [its list](https://support.apple.com/en-us/125666) (excerpt).
- **Individuals:** [guideline 5.1.1(ix)](https://developer.apple.com/app-store/review/guidelines/) says only "gambling" (confirmed). A notice quoted in [November 2026](https://github.com/lyskouski/app-game-fantasyland/issues/132) goes further: "we are no longer allowing simulated gambling apps submitted by individual developers". A [2020 notice](https://developer.apple.com/forums/thread/662141) says the same. The way round is a limited company ([£100 online, then £50 a year](https://www.gov.uk/government/news/companies-house-fees-are-changing-from-1-february-2026)) with a D-U-N-S business number.
- **Rude dealer (confirmed):** frequent crude humour is 13+, frequent suggestive themes 16+, and [AI output counts](https://developer.apple.com/news/?id=ks775ehf). A romantic or sexual companion is [18+](https://developer.apple.com/news/?id=yxkh08us).
- **Children (excerpt):** Google's [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335) lists simulated gambling as a violation in apps aimed at children.
- **Comparable apps (excerpt):** [Zynga Poker](https://play.google.com/store/apps/details?id=com.zynga.livepoker&gl=gb), [Trickster Cards](https://apps.apple.com/gb/app/trickster-cards/id982267355) and [Plato](https://apps.apple.com/us/app/plato-fun-multiplayer-games/id1054747306) are rated 18. [Play 25](https://apps.apple.com/ie/app/play-25/id6738761113), an Irish Twenty-Five app, is 4+. [Poker Now](https://www.pokernow.com/) runs only in the browser. [GamePigeon](https://apps.apple.com/us/app/gamepigeon/id1124197642) dropped poker in 2018 over the individual-developer rule.

Options, best first (my view):
1. Family app in the stores, chip games on the web.
2. A separate 18+ poker app later, from a company. It risks Apple's duplicate-app rule (4.3).
3. Poker with no chips or betting. This falls outside Apple's definition, but PEGI may still say 18 (not confirmed).
4. One 18+ app, which shuts out children.

## 2. Online safety (Q5)
- **Scope (excerpt):** the Act covers content shared ["publicly or privately"](https://www.legislation.gov.uk/ukpga/2023/50/section/236), and [individuals and tiny services](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/helping-small-services-navigate-the-online-safety-act) are included. Email, SMS and [one-to-one live voice](https://www.legislation.gov.uk/ukpga/2023/50/section/55) are exempt; group voice is not. Content a service publishes itself is not covered.
- **Preset phrases (not confirmed):** [Ofcom's gaming page](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/the-online-safety-act-and-gaming-know-the-risks-know-the-rules-know-how-to-comply) names profiles, avatars, voice and text chat, but not preset phrases. One [legal article](https://www.lexology.com/library/detail.aspx?g=82f24f6c-3cb2-473f-8261-9654fb60553e) says emotes at poker tables may bring a service into scope.
- **Duties if in scope (excerpt):** within three months of launch, an [illegal-content risk assessment](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/illegal-content-duties-under-the-online-safety-act) and a [children's access assessment](https://www.ofcom.org.uk/os-toolkit/child-access-assessment/childrens-access-assessment-tool), then a children's risk assessment if children are likely users. Also clear terms, a complaints route and a yearly review.
- **What to do (my view):** assume the app is in scope and do these. Without free text, voice or photos, most risks should come out low. Use preset avatars and host-approved nicknames, and let families talk over WhatsApp or FaceTime.
- **AI dealer (excerpt):** a [consultation](https://www.gov.uk/government/consultations/ai-chatbots-closing-gaps-and-updating-the-online-safety-acts-illegal-content-duties) closing 26 January 2027 proposes chatbot duties and leans against a small-provider exemption. Keep even the chattiest dealer setting to games and light conversation (my view).
- **Under-16s (excerpt):** [draft rules](https://www.legislation.gov.uk/ukdsi/2027/9780348289893) due 26 May 2027 exempt services mainly for playing games.
- **Ireland and EU:** invite-only tables are not "public", so the [Digital Services Act](https://eur-lex.europa.eu/eli/reg/2022/2065/oj/eng) platform rules should not apply (my view). Ireland's code covers only [designated video platforms](https://www.cnam.ie/industry-and-professionals/online-safety-framework/online-safety-code/designations-and-online-safety-code-application/) (excerpt).

## 3. Voice and data protection (Q7)
- **Voice (excerpt):** recording a conversation is not biometric in itself. Software that [enrols people and attributes speech to them](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/biometric-data-guidance-biometric-recognition/biometric-recognition/) is. EU guidance wants voice models kept [on the device](https://www.edpb.europa.eu/system/files/2021-07/edpb_guidelines_202102_on_vva_v2.0_adopted_en.pdf).
- **Lawful design (my view):** the phone says who is speaking and the software only transcribes. Delete audio afterwards. On a shared tablet, tap your seat first.
- **Third-party AI (confirmed):** Apple requires explicit permission before personal data goes to one (5.1.2(i)). AI on self-hosted hardware should avoid this (my view).
- **Children (excerpt):** the ICO [Children's Code](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/services-covered-by-this-code/) covers games children are likely to use. Consent ages are 13 in the UK and [16 in Ireland](https://www.dataprotection.ie/sites/default/files/uploads/2023-04/DPC_ChildrensData_ParentalConsent.pdf).
- **EU representative (excerpt):** [needed](https://ico.org.uk/media2/migrated/4031113/ic-327905-y2y5-knowledge-hub-territorial-scope.pdf) unless processing is occasional and low-risk. A family-only pilot may be exempt (not confirmed).
- **ICO fee (excerpt):** [£52 a year](https://ico.org.uk/for-organisations/data-protection-fee/data-protection-fee/), or £47 by direct debit.

## 4. Donations (Q4)
- **Apple (confirmed):** in-app tips to the developer are allowed (3.1.1), at [15%](https://developer.apple.com/app-store/small-business-program/) for small developers. In the EU, an [external link](https://developer.apple.com/support/apps-in-the-eu/) costs them 10%, with a 12-month commitment. US links need no entitlement. I found no UK equivalent.
- **Not confirmed:** developers report ["Buy Me a Coffee" links](https://medium.com/@robert-baer/my-ongoing-battle-with-apple-over-a-buy-me-a-coffee-link-is-over-9c158df81c05) being rejected, and Apple's commission on US links is still in court.
- **Google (confirmed):** since 30 June 2026 in the UK, EEA and US, [15% through Play Billing or 10% by web link](https://developer.android.com/blog/posts/expanded-billing-choice-and-lower-fees-on-google-play).
- **UK regulator (excerpt):** the CMA designated both firms on 22 October 2025 and [proposed link-out rules](https://www.gov.uk/government/news/cma-consults-on-new-requirements-for-apple-and-googles-mobile-platforms) on 30 June 2026. I found no final decision.
- **Lowest risk (my view):** website only, unlocking nothing. An in-app tip comes second, because earning money points towards [EU "trader" status](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/), which publishes the developer's address and phone number.

## 5. Other store rules (Q1–2)
- **Fees:** Apple [US$99 a year](https://developer.apple.com/programs/enroll/) (confirmed; sterling price shown only at enrolment). Google [US$25 once](https://support.google.com/googleplay/android-developer/answer/6112435) (excerpt).
- **TestFlight (confirmed):** [10,000 external and 100 internal testers](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/). Builds expire after 90 days, and the first external build is reviewed against the same guidelines. Under-13s [may not take part](https://www.apple.com/legal/internet-services/itunes/testflight/us/terms.html) (excerpt).
- **Link-only release (confirmed):** Apple allows finished apps to be [unlisted](https://developer.apple.com/support/unlisted-app-distribution/), which suits this project (my view).
- **Store text (confirmed):** Apple wants it suitable for ages 4+ (2.3.8), so list shithead as "Palace".
- **AI content (excerpt):** Google requires an [in-app way to report](https://support.google.com/googleplay/android-developer/answer/13985936) offensive AI output.

## 6. Gambling law (Q6)
- **UK (excerpt):** gaming means playing [for a prize](https://www.legislation.gov.uk/ukpga/2005/19/section/6). The [Gambling Commission](https://www.gamblingcommission.gov.uk/about-us/page/virtual-currencies-esports-and-social-gaming-discussion-paper) says social gaming without one is currently outside the law.
- **Ireland (excerpt):** the [2024 Act](https://revisedacts.lawreform.ie/eli/2024/act/35/section/2/revised/en/html) needs both a payment and a prize.
- **Crossing the line (my view):** real stakes, "settle up" screens, entry fees, prizes, selling or swapping chips, or chips as thanks for donations.

## 7. EU AI Act (Q8)
The [2026 amendment](https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng) kept the 2 August 2026 date; only machine-readable marking was delayed, and only for existing systems (excerpt). [Commission guidelines](https://eur-lex.europa.eu/eli/C/2026/6005/oj) want a clear notice before first contact, suited to children and older people; terms and conditions are not enough. Keep a large "AI" badge visible throughout (my view).

## Still open
- **Not confirmed:** whether storing player content needs an EU legal representative under the Digital Services Act (I found no small-firm exemption), and whether Irish law exempts home games for real money.
- **Still to decide:** web-only chip games or a limited company, and who in Ireland could be the EU representative.
- **Next date:** Apple's new rating questions are due by 12 January 2027.
