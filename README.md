# Attending

A free Mac app for learning medicine. Your notes, diagnostic schemas, illness scripts, journal articles and cases live in one library, and the things you want to remember become spaced-repetition cards. Everything is stored on your Mac and works without internet.

## What it does

- **Library.** Notes, branching diagnostic schemas, illness scripts, articles with their PDFs, and cases. Entries are sorted by organ system and by specialty, link to each other, and can be compared side by side.
- **Cards.** Fill in the blank, question and answer, both directions, and image labels. Scheduling uses FSRS, the same algorithm as Anki. You can copy decks from Anki with their review history. Your Anki collection is only read, never changed.
- **Filled-in cases and articles.** The model reads the PDF of a case or article and fills in its empty sections. Every line links to its page and highlights the sentence behind it. Lines whose numbers or wording are not in the paper are left out, and your own writing is never changed.
- **Reading and writing in full screen.** An article and any note, illness script or schema from your library share the full screen, and you can write in the note as you read. The app picks the note on the same topic and remembers your choice for each article. You can also start from a note and put an article beside it. Drag the line between them, split them evenly, or let either one take the whole screen. The article can also open in a second window: with two monitors, the article fills one and your note fills the other. Works with PDFs and with articles saved as text.
- **Highlights and margin comments.** Highlight a PDF in four colors and write comments in the margin beside a passage or anywhere on the page. Any comment or highlight can become a card, one at a time or all in a row. They are kept in your library, can be searched, and never change the PDF file.
- **Sorted by type.** Articles and cases are grouped into review articles, case records and case series, and research, with randomized trials, systematic reviews and meta-analyses apart. The type comes from PubMed or the first page of the paper, and you can change it.
- **In short.** A paper you have marked as read opens with up to three lines that remind you what was in it, each linked to its page.
- **Related entries.** A case or article shows your notes on the same subject, and a note shows related cases and articles beside it.
- **Save from Chrome.** A button in Google Chrome saves the article you are reading, with its PDF when your access allows it. Built for NEJM, JAMA, The Lancet and PubMed, and it works on other journal sites. On any other webpage or blog, it takes the text, tables and pictures, leaves out menus and ads, and makes a PDF with real text. The same text is kept beside the PDF, where you can edit it and then update the PDF. Highlights and comments move to the updated PDF. An article saved while the app is closed is added the next time it opens.
- **Drafted cards.** The model reads an entry, a PDF or a selected passage and proposes cards that teach the topic: when to suspect a condition, how to confirm it, what to do first and why. Cards about what happened to one patient, or about a study's design and statistics, are left out. Each card has to quote a sentence from the source and pass a second check against it. It is then compared with the newest official guideline on that disease: a card the guideline contradicts is left out, with the guideline's sentence shown, and every other card says what it was compared with, or that it could not be. Nothing is studied until you approve it.
- **Review synthesis.** Pick a topic or an organ system and the app gathers the matching portions of your notes, sorted by theme. Choose which to keep and they become one review page. Your words are copied exactly, each portion links to its note, and the page offers to update when a note changes. Review pages can be saved as PDFs.
- **Home page.** Your due cards come first, then recommended reading in two short lists: articles that strengthen topics you have notes on, starting with the ones you may be forgetting, and reviews that fill in topics you have not studied yet. These come only from NEJM, JAMA and The Lancet, and new ones are looked up about once a day when you open the page.
- **Recommended reading.** Recent guidelines, reviews and trials from NEJM, JAMA and The Lancet, and from other journals only when those three have nothing new, for the topics in your notes, and for common internal medicine topics you have not studied yet. Only topic names are sent.
- **Need the PDF.** An article saved with only its abstract stays out of your reading list and waits under Need the PDF, with a link to its journal. Its page says that the article is not attached. When you add the PDF from Chrome or from your Mac, the PDF joins that article and it moves to your reading list.
- **Guideline watch.** Every Monday the home page checks PubMed for new official guidelines from the societies that write them, and keeps the last six months. Each one shows its official summary, a link to the society's own list of changes when there is one, the entries in your library on that topic, and a warning if the journal has posted a notice of concern or a retraction. It can miss a guideline that PubMed does not label clearly.
- **Newer guidance.** When you open an article, a banner lists official guidelines and definitions on that disease that came out after it, from the societies that write them, such as ACC/AHA, ESC, IDSA, KDIGO and ACR. It covers more than 100 conditions and reads PubMed, so it can miss a guideline that PubMed does not label clearly.
- **Learn.** A lesson on any topic, written from the newest official guidelines, your library and current PubMed abstracts, with numbered sources. The guideline is looked up first and wins over older sources. Many guidelines are not free to read, so the lesson lists each one with how much of it could be read. Save a guideline to your library with its PDF and later lessons and cards read it in full. It also suggests lessons on what you are forgetting.
- **Second brain.** A map of everything you have saved. Click a dot to see what it connects to. It is built automatically from your links, organ systems, and the ideas entries and cards share. Each organ system also has a page that pulls together what you know, with a source for each line.
- **PubMed.** Search for articles and save them. When the full text is free, it is saved for reading offline.
- **Ask OpenEvidence.** The OpenEvidence site opens inside the app under your own account. Copy an answer and the app compares it with your pages, then suggests flash cards and additions. You approve each one, and it is saved with its source and date. The app never reads the site by itself. You need your own OpenEvidence account, and its terms apply to you.
- **Ask my library.** Answers from your own library, and from PubMed if you choose, with the passages shown. When your library has nothing on the topic, the answer says so.

## The model

The default is Google's MedGemma 2, which is free and runs on your Mac through [Ollama](https://ollama.com). The app downloads both for you.

| Choice | Download | Suggested memory |
|---|---|---|
| Light | about 7.5 GB | 16 GB |
| Heavy | about 19 GB | 32 GB |

If you have an API key, you can connect Claude, OpenAI, Gemini, or any service that uses the OpenAI format in Settings. That service then receives your questions and the parts of your library needed to answer them, and it bills your account. Keys are encrypted with the macOS keychain and are never included in backups.

## Install

You need a Mac with Apple silicon, macOS 14 or later, and [Node.js](https://nodejs.org) 24 or later.

```sh
git clone https://github.com/jedward925/Attending.git
cd Attending
npm install
npm run package
```

Then move `release/mac-arm64/Attending.app` to your Applications folder.

### The Chrome button

In the app, open Settings and choose Set up under Save from Chrome. Then, once, in Chrome: go to `chrome://extensions`, turn on Developer mode, drag the folder "Attending for Chrome" onto the page, and pin the button. Developer mode has to stay on.

## Your data

The library is in `~/Library/Application Support/Attending/Library`. A backup is saved every day, the last 30 are kept, and you can copy each one to a second folder. The app sends nothing anywhere unless you download a model, search PubMed, look for reading (the home page does this by itself about once a day, and sends only topic names), show the home page (it checks for new guidelines every Monday, and sends nothing about you or your library), open a guideline there (sends its PubMed ID), sort saved articles by type, open an article (the check for newer guidelines sends its PubMed ID and the name of the condition), fill in an article saved without its PDF, start a lesson or draft cards (the guideline check sends the name of the disease and, for a saved article, its PubMed ID), save a webpage or blog (its pictures are downloaded from the addresses on that page, without your sign-ins), use OpenEvidence, or connect an outside service.

The Chrome button looks at a page only when you click it, and it hands the article to the app on your Mac and to nothing else. The app then looks a journal article up on PubMed for its details. A webpage or blog is not looked up. The text extraction is [Mozilla Readability](https://github.com/mozilla/readability), under the Apache 2.0 license.

Do not enter anything that identifies a patient.

## For study only

Attending is not a medical device and is not for making decisions about patients. Models make mistakes, including confident ones. Check what matters against a current guideline. MedGemma is covered by [Google's Health AI Developer Foundations terms](https://developers.google.com/health-ai-developer-foundations/terms).

## Development

```sh
npm start        # build and open
npm test         # unit tests
npm run build && npm run e2e   # walk through the app in a hidden window
npm run e2e:chrome             # the Chrome button, with E2E_APP set to the packaged app and E2E_CHROME to a Chromium for testing
```
