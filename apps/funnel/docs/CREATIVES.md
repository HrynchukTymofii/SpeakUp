# Unmuted funnels: creatives list + Nano Banana prompts

Every image the quiz (`/`) and v1 (`/v1`) funnels use, plus the new ones v1 needs.
Images live in `apps/funnel/public/img/{people,scenes,objects}/<name>.webp`. Keep the file names so they drop in.

## How to use

- **Backgrounds:** Nano Banana can't make transparent PNGs. Generate on the plain background in the prompt,
  then remove it (remove.bg / Canva background remover). Export WebP.
- **Same people everywhere:** make the 12 portraits (A) first, then attach a portrait as a reference image for
  that person's scenes ("the man from the attached photo…").
- **Good/bad pairs:** make the _good_ version first, then edit that same image ("Same photo, same people and
  room, but…").
- **Shared style line:** append to every prompt in A, B and D:

```
Photorealistic editorial photograph, natural soft light, 50mm lens, shallow depth of field, real skin texture (not plastic or over-retouched), modern muted palette with deep navy #0F1B3D and cobalt blue #2F5EF0 accents, no text, no logos, no watermark.
```

---

## A. Portraits: 12 images, 4:5 (`people/`)

Used on: the man/woman first screen, the age screen, email, profile reveal, plan.

Template:

```
Waist-up portrait of a {PERSON}, wearing {OUTFIT}, facing the camera with a warm, genuine smile, relaxed confident posture, centered with the head in the upper third, plain soft light-grey background #ECEEF5, even softbox light. 4:5.
```

| File                   | {PERSON}                                                | {OUTFIT}                                |
| ---------------------- | ------------------------------------------------------- | --------------------------------------- |
| `p-man-young`          | 25-year-old man, short dark-brown wavy hair             | navy crew-neck sweater                  |
| `p-man-mid`            | 38-year-old man, dark-brown hair, light stubble         | slate-blue knit sweater                 |
| `p-man-older`          | 50-year-old man, salt-and-pepper hair, short grey beard | navy zip jacket over a white T-shirt    |
| `p-man-silver`         | 60-year-old man, neat silver hair, clean-shaven         | beige linen shirt                       |
| `p-man-blond-young`    | 26-year-old man, short blond hair                       | light-blue oxford shirt                 |
| `p-man-blond-mid`      | 40-year-old man, blond hair, trimmed beard              | charcoal polo                           |
| `p-woman-young`        | 25-year-old woman, long dark-brown hair                 | cream knit top                          |
| `p-woman-mid`          | 38-year-old woman, shoulder-length brown hair           | navy silk blouse                        |
| `p-woman-older`        | 50-year-old woman, auburn bob                           | soft blue cardigan                      |
| `p-woman-silver`       | 60-year-old woman, short silver hair                    | white shirt with a navy blazer          |
| `p-woman-blonde-young` | 26-year-old woman, long blonde hair                     | white T-shirt with a light denim jacket |
| `p-woman-blonde-mid`   | 38-year-old woman, shoulder-length blonde hair          | cobalt-blue sweater                     |

Optional: a few mixed-ethnicity versions to test against the current set.

---

## B. Scenes: 12 images, 5:4 (phone pair 9:16) (`scenes/`)

**1. `meeting-pos`**

```
A professional in their 30s speaking at a modern office meeting table, four colleagues leaning in and nodding, one taking notes, glass walls and daylight; the speaker gestures with one open hand, confident and calm. 5:4.
```

**2. `meeting-neg`** (edit of 1)

```
Same photo, same people and room, but the person sits back silently looking down at a notebook while a colleague talks over the table; the others face away from them. Slightly cooler light.
```

**3. `call-man-pos`**

```
A man in his 30s on a video call at a home desk, laptop open, leaning forward, smiling and explaining with his hands, warm lamp light, bookshelf behind. 5:4.
```

**4. `call-man-neg`** (edit of 3)

```
Same photo, but he hovers a finger over the mute button, lips pressed, hesitant, eyes on the screen while others talk.
```

**5. `coffee-pos`**

```
Two colleagues in their 30s at a small café table with coffee cups; one tells a story with animated hands, the other laughs genuinely. Morning window light. 5:4.
```

**6. `coffee-neg`** (edit of 5)

```
Same photo, but the storyteller is now quiet and stirring their coffee, half-smiling awkwardly, while the other person looks at their phone.
```

**7. `phone-woman-pos`**

```
A woman in her 30s on a phone call walking along a bright city street, phone to her ear, confident smile, mid-sentence. 9:16.
```

**8. `phone-woman-neg`** (edit of 7)

```
Same photo, but she has stopped walking, hand on her forehead, tense expression, searching for words.
```

**9. `flipchart-woman`**

```
A woman in her 30s presenting at a flipchart to a small seated team in a bright workshop room, marker in hand, turning toward the audience mid-sentence, engaged faces. 5:4.
```

**10. `group-man`**

```
A man in his 30s speaking to a standing circle of six colleagues at a casual workshop, coffee cups in hands, everyone attentive, open hand gesture. 5:4.
```

**11. `podium-woman`**

```
A woman in her 40s speaking at a conference podium with a microphone, soft blue stage lights, a blurred audience in the foreground, poised and confident. 5:4.
```

**12. `presenter-man`**

```
A man in his 40s presenting slides in a modern conference room, clicker in hand, a blurred chart on the screen behind him, colleagues watching. 5:4.
```

---

## C. Objects: 39 images, 1:1 (`objects/`)

Used on answer cards, info screens, the loader and email. Template (use **instead of** the shared style line):

```
A single {OBJECT}, photorealistic 3D product render, soft studio light, gentle contact shadow, slight three-quarter angle, colors deep navy, cobalt blue and white with a hint of cyan-mint glow, centered, plain white background, nothing else in frame, no text. 1:1.
```

| File              | {OBJECT}                                              |
| ----------------- | ----------------------------------------------------- |
| `book-sound`      | open book with soft sound waves rising from the pages |
| `bubble-bolt`     | glossy speech bubble with a lightning bolt            |
| `bubble-check`    | glossy speech bubble with a check mark                |
| `bubble-dots`     | glossy speech bubble with three dots                  |
| `bubble-heart`    | glossy speech bubble with a heart                     |
| `bubble-star`     | glossy speech bubble with a star                      |
| `bubbles-two`     | two overlapping glossy speech bubbles                 |
| `clapping`        | two hands clapping                                    |
| `cue-cards`       | small stack of speaker cue cards                      |
| `ear-waves`       | human ear with sound waves entering it                |
| `flipchart`       | flipchart easel with a rising line chart              |
| `hand-to-ear`     | hand cupped behind an ear                             |
| `handshake`       | two hands shaking                                     |
| `headset`         | office call headset                                   |
| `hourglass`       | hourglass with sand running                           |
| `laptop-call`     | open laptop showing a video-call grid                 |
| `larynx`          | clean stylized anatomical larynx model                |
| `lungs`           | stylized anatomical lungs                             |
| `masks`           | comedy and tragedy theatre masks                      |
| `megaphone`       | megaphone                                             |
| `mic-handheld`    | handheld microphone                                   |
| `mic-studio`      | studio condenser microphone on a stand                |
| `mirror`          | round hand mirror                                     |
| `mouth-waves`     | lips in side profile with sound waves                 |
| `padlock-open`    | open padlock                                          |
| `paper-plane`     | paper plane                                           |
| `phone-recording` | smartphone showing a voice-memo waveform              |
| `podium`          | lectern with a microphone                             |
| `ribbon`          | award rosette ribbon                                  |
| `spotlight`       | stage spotlight casting a beam                        |
| `stopwatch`       | stopwatch                                             |
| `target`          | archery target with an arrow in the bullseye          |
| `tea`             | cup of tea with steam                                 |
| `trophy`          | trophy                                                |
| `trumpet`         | trumpet                                               |
| `two-chairs`      | two armchairs facing each other                       |
| `gong`            | gong                                                  |
| `quill`           | feather quill pen                                     |

**`profile-speaking`** sits on a dark screen, so it uses its own prompt:

```
Side-profile silhouette of a person speaking, made of glowing cyan-to-cobalt light, soft glow, pure black background. 1:1.
```

Screen-blend it onto the navy, or remove the black.

The other ~35 files in `objects/` (guitar, vinyl, drum…) aren't used on any screen. Skip them.

---

## D. New for v1 reflection screens: 8 stills → 4–6 s video loops

Make each still in Nano Banana in a man and a woman version, 4:5, then animate it with an image-to-video model
(e.g. Veo) into a seamless loop. Export MP4/WebM, silent, under ~1.5 MB each, plus one still frame as the fallback.

**D1. Leader line (screen 8), Wins (16)**

Still:

```
A confident {man/woman} in their 30s speaking to an unseen audience, mid-sentence, open hand gesture, cinematic deep navy #0F1B3D background with a soft cobalt glow behind the head and cyan rim light. 4:5.
```

Motion:

```
Subtle natural speaking: small hand gesture, slight nod, a blink. Static camera, seamless 4-second loop.
```

**D2. Quiet cost (18)**

Still:

```
A {man/woman} in their 30s at a dim meeting table, half-raising a hand then hesitating, lips parted, uncertain, navy-blue moody light, colleagues blurred. 4:5.
```

Motion:

```
The hand rises slightly and lowers again, eyes drop. Static camera, seamless loop.
```

**D3. Own voice (12), voice check**

Still:

```
A {man/woman} in their 30s holding a phone near their face, listening to a voice recording of themselves with a surprised, amused expression, navy background, cool cyan screen light on the face. 4:5.
```

Motion:

```
Small surprised smile grows, slight head tilt. Static camera, seamless loop.
```

**D4. Profile reveal (27), Plan ready (28)**

Still:

```
Chest-up portrait of a calm, confident {man/woman} in their 30s, looking at the camera, deep navy background, cobalt glow behind, crisp cyan rim light. 4:5.
```

Motion:

```
Slow breathing, gentle confident smile, a blink. Seamless loop.
```

---

## E. Not for AI generation

- **Leader photos (screen 7):** Jobs, Oprah, Obama, Brené Brown… AI images of real people can't be used. Use
  licensed or public-domain photos (official portraits, Wikimedia Commons), or keep the initials.
- **Paywall reviews, rating, user count:** must be real. Fake reviews with AI faces are deceptive and in many
  countries illegal.
- **Paywall "What's inside" video:** a real 10–15 s screen recording of a session in the app.
- **Logo:** needs the SVG export (light + dark) or the font name, see `apps/funnel/public/Wordmark 93 · Tight@2x.png`.
