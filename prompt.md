I'm attaching photos of an English reading comprehension exercise (may come from a Chinese textbook). The photos show the passage text, my handwritten Traditional Chinese annotations/glosses for some words (in highlight or pencil), and/or a section with formal vocabulary definitions/glossary, example sentences, and one long-sentence grammar breakdown.

I have a vocab-drill platform built on Next.js + Supabase (not a Claude Artifact anymore). Each unit lives as one row in the `units` table and is imported via a script, `scripts/import-unit.js`, which reads a JSON file shaped like this:

```json
{
  "id": "unit-N",
  "title": "...",
  "eyebrow": "...",
  "summary": "...",
  "order": N,
  "cohort": null,
  "createdBy": "teacher@email.com",
  "zhGloss": "...",
  "structNote": "...",
  "passage": "... full original passage text, paragraphs separated by \\n\\n ...",
  "words": [
    { "pos": "n.", "word": "...", "def": "English definition", "zh": "Traditional Chinese gloss", "ex": "example sentence from the passage" }
  ],
  "blanks": [
    { "sentence": "... sentence with ______ where the word goes ...", "answer": "the blanked word" }
  ],
  "structurePieces": ["chunk 1", "chunk 2", "chunk 3", "chunk 4"],
  "structureSkeleton": ["Subject", "relative clause", "main verb", "rest of sentence"]
}
```

This feeds a student-facing unit screen with: English→Chinese flashcards (with 🔊 pronunciation), a Chinese→English typed-recall drill (no reveal, shuffled, 5-correct-in-a-row to master), a fill-in-the-blank drill (first-letters-only hint that shrinks as the streak builds, 3-correct-in-a-row to master, shown in batches of 10), a sentence-build drill from the long-sentence breakdown, and a "📖 Read passage" button showing the full original text.

Please:

1. Parse the new passage and photos and produce **one JSON file** in exactly the schema above — a flashcard entry for every word I highlighted or annotated (even if not in the formal vocab list), with English definition, Traditional Chinese gloss, part of speech, and an example sentence drawn from the passage; a fill-in-the-blank sentence for as many of those words as possible; one sentence-build breakdown from the "長難句分析" section if present; and the full original passage text in `passage`.
2. Use the next sequential `id`/`order` (continuing on from my existing units), and set `createdBy` to my teacher email so I can still edit it from the dashboard afterward.
3. Use Traditional Chinese characters throughout, matching my own annotations.
4. Give me the finished JSON file — I'll drop it into `scripts/units/` and run `node scripts/import-unit.js scripts/units/unit-N.json` myself to add it to the live database (don't attempt to write to Supabase directly unless I've already given you the project's URL and service-role key in this session).