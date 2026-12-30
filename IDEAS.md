# ClassCade ideas for later

Ideas the owner liked but that are not built yet. One place, so nothing gets lost between chats.
Add an idea here the moment it is put off. When it is built, move it to `UPDATES.md` and delete it here.
Nothing on this list is approved to build: ask first.

## Games

## Checks

### Find more grammar mistakes in free sentences
*Added 26 Dec 2026.*
- [ ] The rules (no AI) are good at missing words and word forms but still miss many other mistakes, and then the sentence counts as
      right. `npx tsx scripts/check-grammar-rules.ts` shows how many of the topics' own example mistakes they find.
      Best source for new rules: real wrong sentences from students (teacher review).

- **The last ElevenLabs voices for the computer players in Spy Among Us** (30 Dec 2026). 103 of 142 topics are recorded (all of A1 and A2, 41 of 44 in B1). 39 are left (3 in B1, 24 in B2, 12 in C1), about 12,200 credits. The owner wants to use the free account's 10,000 credits from the end of January 2027: `npx tsx scripts/generate-spy-voices.ts --credits=9900`, then `scripts/upload-spy-voices.ts`. Until then those topics use the device's voice.
