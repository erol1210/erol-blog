---
title: My PDF translator was printing a photo of every page
description: The first version of my PDF translator turned each page into a low-resolution image, covered the text with white boxes and wrote the translation on top, at 6 points. How the new version replaces the text on the vector page instead.
date: 2026-12-02
tags: [pdf-translator, pdf, testing]
---

PDF Translator translates PDFs on your own machine and tries to keep the layout. It reads the text blocks with PyMuPDF, translates them with the open Helsinki-NLP MarianMT models, and writes a translated PDF plus an editable Word file. Scanned pages go through OCR. I wrote the first version in late 2025.

The output looked fine at a glance. When I came back to the project a year later, I wrote tests before changing anything. They found that it wasn’t fine at all.

## How the first version drew a page

For every page, the old code did three things:

1. it rendered the original page to an image and placed that image as the background of a new page;
2. it drew a white rectangle over each text block;
3. it wrote the translation into the rectangle.

The image was made with `get_pixmap()` and no resolution given. PyMuPDF’s default is 72 dpi. So everything that wasn’t translated became a 72-dpi picture: logos, stamps, table lines, numbers, signatures. You couldn’t select or search any of it, and it went blurry as soon as you zoomed in. The white rectangles also erased whatever was under the text: coloured backgrounds, the lines of a table cell.

## Everything was 6 points

The font size had its own bug. The code searched for the largest size at which the translation still fit its box:

```python
leftover = tp.insert_textbox(r, tx, fontsize=mid, ...)
if leftover == 0:
    best = mid
```

`insert_textbox` returns the height left over when the text fits, and a negative number when it doesn’t. It is almost never exactly zero. So the search never succeeded, and every block was drawn at the smallest size it tried: 6 points. If a translation didn’t fit even at 6 points, the code had already drawn the white box, and it left an empty white hole where the text had been.

I found this by writing the tests first. Ten of them were marked as *strict expected failures*: each one described a confirmed bug and failed as long as the bug was there. The font size was one. Others: URLs and e-mail addresses were swapped out for placeholders before translation and never put back, PDF lines were joined without a space, and the Word export crashed on any PDF with an image. The fixes came in the next commit, and each test flipped from expected failure to plain pass.

## Replacing the text on the vector page

The new version doesn’t take a picture. It copies the original page as it is, vectors and all, removes the original text with *redactions*, and writes the translation into the same box. A redaction is the PDF way of really deleting what is in an area, not just covering it. Images and line art are explicitly kept, so tables, backgrounds and logos stay as they were, and the page stays sharp and searchable.

The first attempt deleted too much. PyMuPDF reports a box for every line of text, and those boxes overlap the lines above and below a little. MuPDF removes every character that touches a redaction area. So redacting one line also deleted the line below it. The fix is to redact only the middle band of each line box and leave the top and bottom quarter alone. That band still crosses every character on the line, which is enough for MuPDF to remove them, and it no longer reaches the neighbours.

![An invented Turkish activity report next to the English PDF the tool made from it: header, colours, table and signature stay in place.](../../../assets/work/pdf-1.png)

A few more details make the result look like the original:

- **Colour and size.** The translation keeps the original text colour and is never drawn larger than the original size.
- **Table cells.** PyMuPDF sometimes returns a whole table row as one block. Blocks whose lines sit side by side, or have large gaps between them, are now split, so each cell is translated and placed on its own.
- **Nothing disappears.** If a translation doesn’t fit, the size shrinks to 6 points, then 4. If it still doesn’t fit, the box grows to the right, then downward. The tool warns only if even that fails.
- **Smaller files.** Only the glyphs that are actually used are embedded. The sample document went from 227 KB to 25 KB.

Two cases still use the old method. OCR text lives inside an image, so there is nothing to redact, and it gets a white box. Rotated pages fall back to a background image, now at 150 dpi.

## What the tests could not find

The test suite fakes the translation model, so it runs in seconds without downloading anything. The first real end-to-end run found a different kind of bug:

- English to Turkish had never worked. There is no `Helsinki-NLP/opus-mt-en-tr` model; the right one is `opus-mt-tc-big-en-tr`.
- Network and disk errors were reported as “model not found”.
- Translating a PDF the tool had made itself produced empty characters. Both files used the same font name, so PyMuPDF reused the old, cut-down font, which lacked the new glyphs. Each page now gets a font name that isn’t already in use.
- A page with almost no text was sent to OCR, and if Tesseract wasn’t installed, the whole file crashed. Now it prints a warning and skips that page.

Some things are still wrong. All text is written with one font file, so headings lose their bold weight, and they come out smaller than the original. An e-mail address can still appear with a stray `_____.` in front of it. These are next.

## What I took from it

A picture of a page is not a page. The old output looked right in a viewer, and that was the only test it ever had. The fake-model tests found the bugs in my code. The real run found the bugs in my assumptions about the world: model names, fonts, missing tools. I needed both.

## Update, 8 December 2026

Most of what was still wrong has been fixed. The text is now translated paragraph by paragraph and written back per style run, so bold, italics and colour stay on the right words. Headings use the document’s own font family, or a system font with the same metrics. On the same kind of test document as above, headings now come out bold and at their original size, and the e-mail address comes through intact. Rotated pages stay vector instead of becoming a background image, and OCR text is covered with the page’s own background colour rather than a white box.

The tool also grew a side-by-side review report that flags untranslated or shrunk lines, a glossary for terms that must stay or change, and a local drag-and-drop page.
