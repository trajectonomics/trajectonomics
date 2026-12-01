# Voice cloning runbook

How we make Thai narration in our two voices, the owner's and Traji's, with iApp's voice-cloning API.
Tried on 2026-12-02; every number below was measured that day unless it says it is from the docs.

## The two voices

| Voice | Reference clip | Needs `denoise=true`? | Result |
|---|---|---|---|
| Owner | 20.0 s, the first 20 s of a screen-recording voice-over | no | 10.3 s of speech from a 150-character text, in about 6 s |
| Traji | 18.8 s, cut at a pause from a 23.7 s file | yes (rejected as `noisy` without it) | 9.7 s of speech from the same text, in about 46 s |

The reference clips and the test outputs are voice recordings of people, so they stay out of this
repository. They are kept on the owner's machine in `~/Documents/voices/`.

## The call

```sh
curl -sS -X POST 'https://api.iapp.co.th/v3/store/audio/tts/clone' \
  --header "apikey: $IAPP_API_KEY" \
  --form-string 'text=<the words to speak>' \
  --form 'consent=true' \
  --form 'denoise=true' \
  --form 'file=@<reference clip>' \
  --output out.wav -w 'http %{http_code} %{content_type}\n'
```

- **`text` is what the voice says**, not the transcript of the reference clip. Send it with
  `--form-string` so a Thai text or a leading `@` is never read as a file.
- **The key comes from `IAPP_API_KEY`**, set in the shell. Never write it into this repository, a
  script, a brief or a PR. A key pasted into a chat is exposed there: replace it in the iApp dashboard.
- **`consent=true` says the speaker agreed to be cloned.** Send it only for a voice that is ours: the
  owner's or Traji's.
- **The reference clip is 10 to 20 s of clean speech from one speaker** (WAV or MP3, up to 20 MB). Cut
  a longer file at a pause with `ffmpeg -i in.mp3 -t 18.8 -c:a libmp3lame -b:a 192k ref.mp3`, then
  check the pauses first with `ffmpeg -i in.mp3 -af silencedetect=noise=-35dB:d=0.25 -f null -`.
- **A rejected clip returns HTTP 400 with a JSON body** (`reference rejected (noisy): use about
  10-20s of clean speech`). `--output` then saves that JSON as `out.wav`, so check the HTTP status
  before you play the file. Retry with `denoise=true`; it is slower (6 s became 46 s).
- **One request takes up to 1,000 characters** (the docs say about 100 s of audio; our test ran at 14.6 characters per second, so about 70 s).
  Split a longer script at the
  end of a sentence.
- Optional fields: `style` (`neutral`, `friendly`, `cheerful`, `calm`, `serious`, `sad`, `excited`,
  `empathetic`) and `format` (`wav` or `mp3`). `voice` does not work with `/clone`.

## Cost

Docs (`iapp.co.th/docs/speech/text-to-speech/text-to-speech-v3`): 0.04 IC per 100 characters,
rounded up to the next 100, from 2026-12-01. One IC is ฿1.25 at the base price (before 7% VAT), so
one 150-character test costs about 0.08 IC (฿0.10).

Five hours of narration is about 235,000 to 265,000 characters, so about 94 to 106 IC (฿118 to ฿133
before VAT), plus anything we regenerate. Send full 1,000-character requests: each short request rounds
up and costs more. The response does not report the credits used, so read the balance in the iApp
dashboard. An older blog post still says 1 IC per 400 characters and a free alpha; the docs win.

## Prove a take

Never trust the player alone: transcribe the output and compare it with the text you sent. Whisper
runs locally (the models are in the Hugging Face cache) and sends nothing out:

```py
# transcribe.py, run: uv run -q --python 3.12 --with faster-whisper --with 'av==13.1.0' python transcribe.py out.wav
import sys
from faster_whisper import WhisperModel

model = WhisperModel("large-v3", device="cpu", compute_type="int8")
segments, info = model.transcribe(sys.argv[1], language="th", beam_size=5)
for s in segments:
    print(f"{s.start:.2f}-{s.end:.2f} {s.text}")
```

`av==13.1.0` is pinned because the newest `av` fails on the `metadata_errors` argument that
`faster-whisper` passes (`TypeError: open() got an unexpected keyword argument`), and `av` 14 tried to
build from source here and failed. A match proves the words, not the likeness: listen to the take
beside its reference clip.
