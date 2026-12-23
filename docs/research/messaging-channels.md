| Channel | Works today? | Set-up | Cost, UK / Ireland | Main risk | Verdict |
|---|---|---|---|---|---|
| App and web push | Yes | Low (web), medium (app stores) | No message fee | iPhone sites must be added to the Home Screen | **Now** |
| WhatsApp share link, no bot | Yes | None | Free | A person must tap send | **Now** |
| Telegram bot | Yes | Minutes | Free | Players need Telegram; open Ofcom case | **Now** |
| Email | Yes | Low | Free to 3,000 a month | Easily missed | **Now**, as backup |
| SMS | Yes, with a number in each country | Medium | One game: £1.02–£1.63 (ClickSend) / $2.14–$3.42 (Twilio) | Irish replies need an Irish number | **Later**, when someone needs it |
| WhatsApp bot | Yes, one-to-one | Medium | 1,000 free a month, then $0.0220 / $0.0171 each | Terms exclude personal use | **Later**, small pilot |
| Discord | Yes | Low | Free | Unlikely to suit older players | **Later** |
| RCS | In theory | High, 4–6+ weeks | $0.056–$0.1288 / $0.0779–$0.1792 a message | No Irish iPhone support found | **No** |
| Messenger | Partly | Medium | Not checked | 24-hour window | **No** |
| Signal, Apple Messages for Business | No | – | – | Their terms rule it out | **No** |

**How I checked:** this session's network rules blocked developers.facebook.com, www.twilio.com and www.comreg.ie, which would have to be allowed in its network settings. I stopped fetching pages and used search extracts, mostly of primary sources. Recheck prices before committing.

## 1. WhatsApp

**The free reply window ended on 1 October 2026.** Each business number now gets 1,000 free "service" messages a month (replies within 24 hours of the player's last message), then pays per message. Utility templates are charged even inside the window ([Meta, 30 Sep 2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages), [Twilio](https://help.twilio.com/articles/53100480177819)).

- **Rates:** UK $0.0220 and Ireland $0.0171 ("Rest of Western Europe"), for service and utility alike. These come from a reseller, [360dialog](https://360dialog.com/blog/whatsapp-service-message-charging-october-2026/), and third-party country lists, not Meta's own rate card.
- **What 1,000 covers:** about 25–40 one-player games of Twenty-Five, shared across all players. Meta says accounts with no payment card simply stop at the limit, a handy spending cap. 360dialog says they get nothing.
- **Slow games:** after 24 hours' silence an approved template is needed. Meta classes messages asking users to log in and pick up where they left off as marketing. "Your turn" may therefore cost the higher marketing rate ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization)).
- **Set-up:** a dedicated number. New accounts can start chats with 250 people a day ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/upcoming-messaging-limits-changes/)). I found no published review times.
- **Individuals:** an individual can technically start unverified, but the terms say business use only, "not for personal use" ([terms](https://www.whatsapp.com/legal/WhatsApp-Terms-for-WhatsApp-Business-Platform)).
- **Groups:** these need an [Official Business Account](https://developers.facebook.com/documentation/business-messaging/whatsapp/official-business-accounts/) (verified business, 30 days on the platform), hold eight people at most and bill per recipient ([Meta, Jun 2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/), [pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/pricing/)).
- **AI rule:** since 15 January 2026, AI providers are barred where AI is the primary function, as Meta judges it ([terms, 4.7](https://www.whatsapp.com/legal/business-solution-terms)). Regulators have forced exceptions for general-purpose assistants: [Italy](https://techcrunch.com/2025/12/24/italy-tells-meta-to-suspend-its-policy-that-bans-rival-ai-chatbots-from-whatsapp/) (24 Dec 2025), the [European Commission](https://ec.europa.eu/commission/presscorner/detail/en/ip_26_1276) (9 Jun 2026, [under appeal](https://eulawradar.com/case-t-52126-meta-platforms-v-commission-whatsapp-rival-ai-assistants-and-the-price-of-access/)) and the UK's [CMA](https://www.gov.uk/government/news/cma-orders-meta-to-allow-rival-ai-agents-access-to-whatsapp) (14 Dec 2026, for +44 users). I couldn't confirm that Meta has changed its UK terms yet.
- **This app's bot:** I think a rules-driven card game with AI-written banter is unaffected, because the AI is incidental. I found no Meta statement on games. Don't offer open-ended chat with the dealer.
- **Poker:** "entirely free-to-play games" need no gambling permission, so play chips look fine if never sold or redeemable ([policy, undated](https://business.whatsapp.com/policy)).
- **Features:** three reply buttons or a [ten-row list](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-list-messages), plus images and links. A five-card hand fits a list.
- **Privacy:** Meta decrypts messages to pass them to the business and keeps them for up to 30 days ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/data-privacy-and-security/)).
- **Share link:** `https://wa.me/?text=...` opens WhatsApp with the text ready and lets the player pick the chat ([FAQ](https://faq.whatsapp.com/5913398998672934)).
- **Baileys and whatsapp-web.js:** avoid. WhatsApp says linking unofficial apps can bring a permanent ban ([FAQ](https://faq.whatsapp.com/1217634902127718)), and developers report bans even at low volume ([GitHub](https://github.com/tulir/whatsmeow/issues/810)). I found no reliable ban rate.

## 2. Telegram

- **Cost and limits:** free, at about one message a second per chat and 20 a minute per group ([FAQ](https://core.telegram.org/bots/faq)).
- **Features:** buttons, images and [Mini Apps](https://core.telegram.org/bots/webapps), which can run the full web game inside Telegram. Since 14 July 2026, bots can also post group messages only one player sees ([Telegram](https://telegram.org/blog/communities-editor-invisible-messages)). That suits showing a hand, but delivery isn't guaranteed, so keep a private-chat copy.
- **Privacy:** by default, bots in groups see only commands and replies meant for them. Only secret chats and calls are end-to-end encrypted ([Telegram](https://core.telegram.org/techfaq)).
- **Play-chip poker:** I found no gambling clause in extracts of the [bot terms](https://telegram.org/tos/bot-developers), but couldn't read them in full.
- **Availability:** I found no block in either country. Ofcom's investigation, opened 21 April 2026, has no decision that I could find ([Ofcom](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/investigation-into-the-provider-of-telegram-and-its-compliance-with-duties-to-protect-users-from-illegal-content-under-the-online-safety-act-2023)). UK under-16 restrictions are planned for 26 May 2027. WhatsApp and Signal are meant to be outside them; Telegram and Discord are unclear ([Ofcom](https://www.ofcom.org.uk/online-safety/protecting-children/consultation-guidance-for-social-media-services-on-new-duties-to-raise-the-user-age-to-16), [government](https://www.gov.uk/government/news/social-media-to-be-banned-for-under-16s-in-landmark-government-move-to-givekids-their-childhood-back)).

## 3. SMS

| Provider | UK: out / in / number per month | Ireland: out / in / number per month |
|---|---|---|
| Twilio, Nov 2026 | [$0.056 / $0.0075 / $2.50](https://www.twilio.com/en-us/sms/pricing/gb) | [$0.0779 / $0.0075](https://www.twilio.com/en-us/sms/pricing/ie) / [$6.50, undated](https://www.twilio.com/content/dam/twilio-com/pricing-data/en/csv/PMded94a0dae30eaaec0f115f22859bd38_SiteNumbersPricing.csv) |
| ClickSend | [4.07p / free / £2.52](https://www.clicksend.com/gb/pricing/), three-month minimum | [Two-way supported](https://help.clicksend.com/en/articles/44045-ireland-353), price not found |
| PureSMS, ex VAT | [2.8p / free / £10](https://puresms.uk/pricing) | [3.65p out](https://puresms.uk/destinations/ireland), Irish number not confirmed |
| Own SIM in an Android phone | Bundle price | About [€12.99 a month](https://www.matched.ie/mobile/gomo-review) (GoMo, [10,000-text fair use](https://gomo.ie/static/media/pricing/files/GoMo_Terms_Mobile.pdf)) |

[Plivo](https://www.plivo.com/docs/messaging/sms-availability) now wants a $1,000 monthly commitment. I couldn't find Vonage, Telnyx or AWS message rates.

- **Irish numbers:** they can receive SMS, and one is needed. Twilio says Three and Meteor (now eir) don't carry foreign numbers, so the sender is swapped for a name nobody can reply to ([Twilio](https://www.twilio.com/en-us/guidelines/ie/sms)). That page also says Twilio doesn't support Irish numbers for SMS, yet its price file lists them.
- **Set-up:** ClickSend asks for business details for an Irish number. Twilio accepts an individual's ID and an [Irish address](https://www.twilio.com/en-us/guidelines/ie/regulatory).
- **ComReg registry:** it covers sender names, not ordinary numbers ([Q&A](https://www.comreg.ie/industry/electronic-communications/nuisance-communications/sms-sender-id-registry/registry-qa/), [Esendex](https://www.productsupport.esendex.com/sender-id-regulations-when-sending-sms-to-ireland/)). Unregistered names show as "Likely Scam"; blocking was deferred and I found no new date ([ComReg, Aug 2026](https://www.comreg.ie/industry/electronic-communications/nuisance-communications/sms-sender-id-registry/)). Sending from a number avoids it.
- **UK rules:** Ofcom rejected a sender registry on 15 July 2026. Pay-as-you-go SIMs get sending limits from 18 January 2027, and business senders face identity checks from 15 July 2027 ([Ofcom](https://www.ofcom.org.uk/siteassets/resources/documents/consultations/category-3-4-weeks/consultation-combatting-mobile-messaging-scams/main-document/statement-combatting-mobile-messaging-scams.pdf?v=423155), [ISPreview](https://www.ispreview.co.uk/index.php/2026/07/ofcom-introduce-new-uk-rules-to-tackle-mobile-messaging-scams.html)).
- **Own SIM:** [SMS Gateway for Android](https://sms-gate.app/) is free and open source. Consumer terms are the risk: [giffgaff](https://www.giffgaff.com/terms) bans gateways that serve third parties. I couldn't find GoMo's position.
- **Symbols:** plain text allows 160 characters. One ♥ or emoji cuts that to 70 ([Twilio](https://www.twilio.com/docs/glossary/what-sms-character-limit)). My sample five-card prompt was one part in plain text and two with suit symbols, so write "5H".
- **Privacy:** SMS is one-to-one and unencrypted, so networks can read hands.

**One game of Twenty-Five** (25–40 plays, one prompt and one reply each, excluding number rental and any carrier fees):

| | Plain text | With suit symbols |
|---|---|---|
| Twilio UK | $1.59–$2.54 | $2.99–$4.78 |
| Twilio Ireland | $2.14–$3.42 | $4.08–$6.53 |
| ClickSend UK | £1.02–£1.63 | £2.04–£3.26 |
| PureSMS UK, ex VAT | £0.70–£1.12 | £1.40–£2.24 |
| Own SIM | In bundle | In bundle |

Players also pay their own network for replies.

## 4. RCS

Not realistic. Twilio covers both countries at the prices above (Nov 2026) but allows four to six weeks or more for [onboarding](https://www.twilio.com/docs/rcs/onboarding), with compliance and carrier review. I found no Irish network with RCS on iPhone ([Apple](https://support.apple.com/en-us/108048), [third-party list, Nov 2026](https://sffgeek.com/2024/07/24/carriers-support-rcs-iphone/)). In the UK, Vodafone iPhones wait until spring 2027 ([MEF, 3 Dec 2026](https://mobileecosystemforum.com/2026/12/03/vodafonethree-deal-brings-iphone-rcs-closer-to-broad-uk-coverage/)). Sources conflict on whether business RCS reaches other UK iPhones ([yes](https://www.infobip.com/blog/apple-rcs), [no](https://useline.io/resources/rcs-vs-sms-business)).

## 5. Others

- **Signal:** no official bot API, and its [terms](https://signal.org/legal/) bar auto-messaging.
- **Apple Messages for Business:** needs an approved provider and live human agents; bot-only services are refused ([Apple](https://register.apple.com/resources/messages/messaging-documentation/policies)).
- **Messenger:** 24-hour window, and the tags for later updates ended on 27 April 2026 ([Meta](https://developers.facebook.com/documentation/business-messaging/messenger-platform/changelog)).
- **Discord:** free, with buttons, private replies and [embedded games](https://docs.discord.com/developers/platform/activities). Fine for a poker group already there.
- **Email:** [Resend](https://resend.com/docs/knowledge-base/account-quotas-and-limits) allows 3,000 a month and 100 a day free, counting incoming mail. Send a link to the game.

## 6. Push

- **iPhone web push** works only for sites added to the Home Screen, on iOS 16.4 or later ([Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)). I found no change in [Safari 27](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/). Android Chrome needs no install (secondary sources).
- **Native push:** Google's service is [free](https://firebase.google.com/products/cloud-messaging), and I found no per-message charge for Apple's. Accounts cost [$99 a year](https://developer.apple.com/programs/whats-included/) for Apple and [$25 once](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) for Google. New personal Google accounts also need [12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).
- **Reliability:** Apple calls delivery [best-effort](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns), and Android can delay normal-priority messages on idle phones ([Google](https://firebase.google.com/docs/cloud-messaging/android-message-priority)). Send turns as high priority, and repeat after a few hours.

## Build order

1. **Web app with push, plus the WhatsApp share link.** It's free, has no gatekeeper and reaches anyone with a smartphone, including friends abroad. Add email as backup.
2. **Telegram bot.** It's free, and it proves the "reply 1 to 5" mode that SMS will reuse.
3. **SMS, once a real text-only player exists.** Use one number per country. For Ireland, try an Irish SIM in a spare Android phone first.
4. **WhatsApp bot, as a pilot inside the 1,000 free messages.** Do this only once registered as a business. It ranks below SMS because anyone with WhatsApp can already open the link.
