This replaces my earlier version. It assumes phones only, a home GPU box serving Qwen4-35B-A3B and a home Mac running Qwen3-TTS. This session's network settings stopped me opening pages (huggingface.co, developer.nvidia.com and www.marktechpost.com failed and would need allowing), so every figure comes from search extracts. Check a source before relying on it. "Published" is a source's figure; "estimate" is mine.

## Recommended pipeline

1. A player taps to talk on their own phone, or presses a big button. The tapped phone tells us who spoke.
2. The app sends a 1–3 second clip home, where Qwen3-ASR-1.7B on the home GPU box turns it into text.
3. Plain code matches the text to one legal move and shows it with an undo. One phone per room plays a ready-made reaction in the dealer's voice.
4. While players think, Qwen4 writes a joke for each type of move and a guard model checks it. When the move lands, the home Mac voices the right one behind the ready-made reaction.
5. If home is off, hosted services stand in for under £1 a night (estimate). Children only ever hear lines a person has approved.

## Components

| Job | Recommended | Runner-up | Licence (in order) | Runs on | Latency |
|---|---|---|---|---|---|
| Who spoke | The tapped phone | None needed | n/a | Phone | None |
| Capture | Recorded clip | Phone's own recogniser, through [Capgo's plugin](https://github.com/Cap-go/capacitor-speech-recognition) | Web standard; MPL-2.0 (secondary source) | Phone | Upload 0.1–0.2 s (estimate) |
| Speech to text | [Qwen3-ASR-1.7B](https://github.com/QwenLM/Qwen3-ASR) (January 2026) | [Nemotron 3.5 ASR Streaming](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b) (June 2026) | Apache 2.0; OpenMDW-1.1 | Home GPU box | [0.13 s for a 1.5 s clip](https://huggingface.co/murphy01242/Qwen3-ASR-1.7B-EXL3-4.25bpw) (published, community, compressed build) |
| Dealer's words | Qwen4-35B-A3B | Claude Haiku 5.5 | [Apache 2.0](https://pandaily.com/qwen4-35b-a3b-open-weights); paid | Home GPU box; hosted | [0.11 s to first word, 52 tokens a second](https://github.com/LowKey88/Qwen4-35B-A3B-NVFP4-DGX-Spark) (published, community) |
| Dealer's voice | Qwen3-TTS 1.7B, cloned from a consenting Irish speaker | Qwen3-TTS 0.6B, faster | Apache 2.0; Apache 2.0 | Home Mac | 0.15–0.35 s to first sound (estimate) |
| Tone check | [Shieldstral 3B](https://mistral.ai/news/shieldstral/) (August 2026) | [gpt-oss-safeguard-20b](https://openai.com/index/introducing-gpt-oss-safeguard/) | Apache 2.0; Apache 2.0 | Home Mac | Not published |
| Home is off | Hosted services (note 7) | Buttons and recorded lines | Paid; free | Cloud; phone | Not measured |

## Notes

**1. Speech to text and Irish accents**

Use Qwen3-ASR-1.7B, but prove it on Irish voices before building on it.
- Published, [British accents](https://arxiv.org/html/2610.06587v1) (October 2026, 90 speakers, short banking commands, quiet and noisy averaged), words wrong: Qwen3-ASR-1.7B 11.1%, Parakeet 16.6%, Whisper Turbo 16.7%, a Nemotron streaming model (version unclear) 18–20%. Even in quiet, about one command in five was misunderstood, hence the undo.
- Published, [Irish English](https://arxiv.org/abs/2610.17761) (October 2026): worst of six British and Irish varieties across 16 systems from 2021–2025, with 16.5% of words wrong, about 9 points worse than southern British. The newest models tested widened the gap.
- Two searches found no Irish figures for Qwen, Nemotron, Parakeet or Whisper large-v3.

What I'd do:
- Record about 200 card calls from Irish and northern speakers, including older ones, half with pub noise. Score the right move, not the right words, and aim for 95% in quiet. Re-run it before any model upgrade.
- Give the model a short card-word list. In [one Mandarin test](https://github.com/vllm-project/vllm/pull/62522) with 20 or more terms, it sometimes tacked the list onto the text.
- Match by sound against the legal moves, because "three" and "thirty" may come back as "tree" and "turty".
- If that falls short, fine-tune. A [hobby project](https://github.com/shravaniwaghmare73/whisper-irish-lora) cut Whisper-small's Irish errors from 11.9% to 9.9%.

An earlier Nemotron returned text in [27 ms](https://www.daily.co/blog/building-voice-agents-with-nvidia-open-models/) (published median) on a DGX Spark, if speed ever matters more. [Voxtral Realtime 4B](https://mistral.ai/news/voxtral-transcribe-2/) takes no word list. I couldn't confirm open weights for [Qwen-Audio-3.0-ASR](https://arxiv.org/abs/2609.07549) (September 2026).

**2. Tap-to-talk or on-device recognition**

Record a clip and send it home. One method then covers the browser and both apps.

| | Clip sent home | Phone's own recogniser |
|---|---|---|
| Works in | Browser, iPhone, Android | The two apps only |
| Card-word list | Yes | iPhone, partly; ignored on Android |
| Irish English | Can be tested and tuned | [Listed on iPhone](https://antongubarenko.substack.com/p/ios-26-speechanalyzer-guide); unconfirmed on Android |
| Home is off | Needs the hosted fallback | Still works |

- Recording works inside a Capacitor iPhone app in [one project](https://github.com/unfoldingWord/tc-mobile/issues/413), but some playback stayed silent, possibly because no tap had unlocked the sound.
- Safari records [MP4 with AAC](https://webkit.org/blog/11353/mediarecorder-api/), so the server must accept that as well as Opus.
- Add the phone's recogniser later as an offline fallback. A forum reply says Apple's SpeechTranscriber module [ignores word lists](https://developer.apple.com/forums/thread/819555).
- Avoid the Web Speech API. [Chrome sends audio to a server by default](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), and it doesn't work in [Android](https://issues.chromium.org/issues/40417848) or [iOS](https://bugs.webkit.org/show_bug.cgi?id=239816) app web views.
- Tap once and stop on silence, with hold-to-talk as an option. That should suit stiff hands, though I found no study.

**3. The voice on the home Mac**

- I found no published figure for a high-end desktop Mac. On an unnamed Apple laptop, the 1.7B model took [0.26–0.32 s](https://github.com/lpalbou/AbstractVoice/pull/4) to first sound and about half a second of work per second of speech; the 0.6B took 0.15 s. With a tuned decoder, an M3 Max reached [0.05 s](https://github.com/spokvulcan/tesseract/pull/569) (model size not stated).
- Estimate for a home Mac: 1–3 s to finish a five-second joke. Voicing four ahead could take 3–11 s, so write them all ahead but voice only the one needed.
- For a first version, send each joke as one finished file. mlx-audio's [`streaming_interval`](https://github.com/Blaizzy/mlx-audio/blob/main/mlx_audio/tts/models/qwen3_tts/README.md) setting is there if sound is needed sooner.
- I found no test of Irish accents in any synthetic voice. Clone an adult with signed permission covering the rude lines, never a celebrity. The cloning model [doesn't officially take mood instructions](https://github.com/QwenLM/Qwen3-TTS/discussions/231), so record several moods and see if they carry over.
- Alternatives: the one open Irish voice, [seamus](https://huggingface.co/Nanite-Labs/nanites-isles-speech-seamus), had 23 minutes of training speech. [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) has British voices only. [Fish Audio Drama 3](https://huggingface.co/fishaudio/drama-3/blob/main/LICENSE) (October 2026) may need a separate licence for a public app. [Chatterbox](https://github.com/resemble-ai/chatterbox) has been unmaintained since August 2026. I didn't re-check Orpheus or Sesame CSM.
- Phone voices: iPhone has one Irish voice, [Moira](https://gist.github.com/Koze/d1de49c24fc28375a9e314c72f7fdae4), in basic quality as far as I could see. Google's newer on-device voices [list only British and American English](https://developers.google.com/ml-kit/genai/text-to-speech/android).
- For players in Ireland, [EU rules](https://digital-strategy.ec.europa.eu/en/policies/guidelines-ai-transparency-obligations) since 2 August 2026 require telling people it's an AI and marking synthetic audio. Get that checked.

**4. Several phones in one room**

A phone cancels only its own speaker from its own mic, [not the phone beside it](https://community.livekit.io/t/echo-in-the-sound-rooms-between/1215), so live group audio in one room would echo or howl. Instead:
- Open the mic only while tapped, and never stream it live.
- Make one phone per room the dealer's voice, with a Bluetooth speaker if the pub is loud. The others stay silent and show captions. Players who scan the same table code share a room, and anyone can take over as the voice.
- When anyone in the room taps, silence the dealer first, then record.
- Never play one line from several phones. Small delays between them sound like an echo.

For chat between rooms, use WhatsApp rather than building it. [It takes 32 people](https://www.business-standard.com/technology/tech-news/whatsapp-web-support-group-video-audio-calling-32-users-126011900772_1.html); [free Google Meet stops at 60 minutes](https://tldv.io/blog/google-meet-time-limit/) with three or more. A call can take the mic from the game on [Android](https://developer.android.com/media/platform/sharing-audio-input) and [iPhone](https://learn.microsoft.com/en-us/azure/communication-services/concepts/known-issues), so one phone per room carries the call on loudspeaker and its owner plays with buttons. So does anyone alone with one phone. During a call, let the dealer speak in one room only and let the call carry it, or people hear it twice.

**5. Who said what**

The tapped phone settles it, so build neither alternative. Published, one shared mic: [Nemotron 3 Diarization](https://huggingface.co/nvidia/Nemotron-3-Diarization) (September 2026) missed or misassigned 17.6% of speech with 5–7 speakers; [pyannote community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) 19.9%, scored differently. Enrolled voices were wrong [37–39% of the time with others talking](https://arxiv.org/html/2509.17091v1), against under 5% in quiet. In a noisy pub I'd expect 30–45% misassigned (estimate). A voiceprint is also [special-category data](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/biometric-data-guidance-biometric-recognition/how-do-we-process-biometric-data-lawfully/) in the UK.

**6. From "I fold" to a reaction (estimate)**

Clip reaches home through the cloud 80–200 ms, speech to text 100–200, matching and rules 20–60, push to phones 50–150, ready-made sound starts 20–100. **Total: about 0.3–0.7 s.** A joke written ahead then needs only voicing: 0.15–0.35 s if streamed, 1–3 s as a finished file. Writing it afterwards adds about 2 s.

One published single-box setup reached about [245 tokens a second](https://github.com/LowKey88/Qwen4-35B-A3B-NVFP4-DGX-Spark) across eight streams (published), so four short jokes should take about 1.5 s (estimate). Write them per type of move, not per legal card, which would reveal the hand to the model.

**7. Hosted fallback (estimate)**

For four hours, assuming 700 spoken moves of 3 s, 300 live lines of 120 characters, 300 model calls of 1,500 tokens in and 300 out, and £1 = $1.29:
- Speech to text, [Voxtral Realtime 3](https://mistral.ai/pricing/api/) at $0.008 a minute: $0.28
- Jokes, [Claude Haiku 5.5](https://www.anthropic.com/claude/haiku) at $0.10 in and $0.50 out per million tokens: $0.09
- Voice, [Azure's Irish voices](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support): [free up to 0.5M characters a month](https://azure.microsoft.com/en-us/pricing/details/speech/), otherwise about $0.58 (secondary source)
- **Total: $0.37–$0.95, about 30p–75p**

**8. Rude but not hateful (my judgement)**

Keep chattiness and rudeness as separate settings. The table runs at the level of whoever needs it cleanest.
- **Children:** recorded lines only, each approved by a person.
- **Family:** recorded lines plus filtered live ones.
- **Adults:** every player opts in. Swearing and mocking someone's play are fine. Slurs, race, religion, Travellers, sexuality, disability, bodies, real tragedies, sexual remarks about players and anything about minors are not.

Live lines pass a blocklist, then the guard model with a written house policy. Any fail or timeout plays a recorded line. Treat player names as text, never as instructions. Have Qwen4 draft large packs for a person to approve, because newer models [write better jokes but repeat themselves](https://arxiv.org/html/2612.21459). I found no guard-model test on Irish or British slang, so try the chosen one on 100 good and bad lines. [Google Play](https://support.google.com/googleplay/android-developer/answer/13985936?hl=en) requires an in-app way to report offensive AI output.

## Test these first, because I couldn't verify them

1. Qwen3-ASR's accuracy on Irish voices.
2. Qwen4 and Qwen3-ASR together on the home GPU box. I found no published test of the pair; lower vLLM's memory share to make room.
3. Qwen3-TTS's time to first sound on the home Mac.
4. The dealer speaking straight after a recording in the iPhone app.

Also unconfirmed: Irish voices or offline Irish recognition on Android, where Safari sends speech audio, and whether hosted providers accept rude lines.
