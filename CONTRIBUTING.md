# とらんすナビに参加する

[English](#contributing-to-transnavi)

とらんすナビ（<https://transnavi.jp>）への誤りの連絡、文章や英訳の提案、Pull Requestを受け付けています。

## 情報を送る

Gitを使わなくても送れます。

- メール：<contact@transnavi.jp>（アカウント不要。公開せずに伝えたいときもこちらへ）
- [GitHub Issue](https://github.com/transnavi/transnavi.jp/issues/new)
- [Discord](https://discord.gg/S8NJGeS3Da)

次のうち、わかるものを添えてください。

- ページのURLまたは施設名
- 直したい内容（文章や英訳なら、いまの文と修正案）
- 根拠になるページのURLと、確認した日

公式サイトに書かれていない医療機関の情報（予約は電話のみ、など）は、確認した時期と経緯を添えてください。「利用者からの報告」の欄に、未確認として分けて掲載します。

## 掲載の基準

- 医療、法律、費用、手続きの記述には、第三者が確認できる出典が必要です。法令、裁判所や省庁の案内、学会のガイドライン、添付文書、査読論文、施設の公式サイトなどを使います。
- 個別の医療指示や法律相談、個人への攻撃、根拠のない評価は掲載しません。医療機関のページには確認できる事実を載せ、口コミやランキングは扱いません。
- 文章は「です・ます」で、手続き、書類、費用などの事実を先に書きます。日本語と英数字のあいだにスペースは入れません。
- 英語は平易な文にします。見出しは文頭だけを大文字にし、用語は`src/data/glossary.json`の英訳に合わせます。

## 変更する場所

| 変えるもの | ファイル |
|---|---|
| 記事 | `src/pages/*.astro` |
| 医療機関 | `src/data/clinics.json`（項目の説明は`src/types/clinic.ts`） |
| 用語集 | `src/data/glossary.json` |
| 出典 | `src/data/references.yml`と`src/data/citation-pages.yml` |
| 英訳 | `src/data/en-overrides.json`（手作業の訳）と`src/data/en-translations.json` |

### 出典をつける

1. `references.yml`に、文献をキーつきで登録します。
2. `citation-pages.yml`の該当ページに、そのキーを加えます。
3. 記事の文を`<Cite src="キー">…</Cite>`で囲みます。
4. `npm run prebuild`で`citations.json`を作り直します。

`citation-pages.yml`にないキーを使うと、囲んだ文ごとページから消えます。`npm run coverage`で確認してください。

### 英語版を更新する

`/en/`は、ビルドした日本語のページと翻訳カタログから作られます。日本語を変えて訳が足りなくなると、`npm run build`が失敗し、足りない文が`dist/en-missing-translations.json`に書き出されます。

訳は`en-overrides.json`に手で加えるか、`npm run translate:en`でまとめて作ります。後者は手元の`codex`を使います。`TRANSNAVI_TRANSLATE_LANE=agy`で`agy`に切り替えられます。文の途中にリンクや出典があると訳が分かれるため、ビルドした英語のページを読んで確かめてください。

## Pull Requestを送る

Node.js 22.12以上が必要です。forkしてブランチを作り、送る前に次を実行してください。

```sh
npm install
npm run test:data
npm run check
npm run build
```

`npm run dev`では英語版、検索、ふりがなが作られません。これらは`npm run build && npm run preview`で確認します。

ひとつのPull Requestには、ひとつの変更だけを入れてください。

## ライセンス

送っていただいたコードは[MIT License](LICENSE.md)、文章とデータは[CC BY-SA 4.0](CONTENT_LICENSE.md)で公開します。ほかの資料から文章や図を使うときは、これらと両立するライセンスか許諾が必要です。

---

# Contributing to TransNavi

Error reports, wording and translation suggestions, and pull requests for TransNavi (<https://transnavi.jp>) are welcome, in Japanese or English.

## Sending information

You do not need Git.

- Email: <contact@transnavi.jp> (no account needed; also for anything you would rather not post publicly)
- [GitHub Issues](https://github.com/transnavi/transnavi.jp/issues/new)
- [Discord](https://discord.gg/S8NJGeS3Da)

Include what you can:

- the page URL or clinic name
- what should change (for wording, the current text and your suggestion)
- a source URL and the date you checked it

For clinic details that are not on the official site, such as phone-only booking, say when and how you learned them. They are listed separately as unverified user reports.

## What we publish

- Medical, legal, cost, and procedural statements need a source others can check: laws, court and ministry guidance, medical society guidelines, package inserts, peer-reviewed papers, or a clinic's own site.
- We do not publish individual medical or legal advice, personal attacks, or unsupported judgments. Clinic pages list verifiable facts, with no reviews or rankings.
- Japanese text uses です・ます, puts facts such as steps, documents, and costs first, and has no spaces between Japanese and Latin characters.
- English text is plain, uses sentence case for headings, and follows the terms in `src/data/glossary.json`.

## Where things are

| To change | Edit |
|---|---|
| Articles | `src/pages/*.astro` |
| Clinics | `src/data/clinics.json` (fields are described in `src/types/clinic.ts`) |
| Glossary | `src/data/glossary.json` |
| Sources | `src/data/references.yml` and `src/data/citation-pages.yml` |
| English text | `src/data/en-overrides.json` (hand-written) and `src/data/en-translations.json` |

### Adding a source

1. Add the source to `references.yml` under a key.
2. Add that key to the page's list in `citation-pages.yml`.
3. Wrap the sentence in `<Cite src="key">…</Cite>`.
4. Run `npm run prebuild` to regenerate `citations.json`.

If a key is missing from `citation-pages.yml`, the wrapped sentence disappears from the page. `npm run coverage` finds these.

### Updating the English version

`/en/` is generated from the built Japanese pages and a translation catalogue. When Japanese text changes and a translation is missing, `npm run build` fails and lists the missing text in `dist/en-missing-translations.json`.

Add translations by hand to `en-overrides.json`, or run `npm run translate:en`, which uses a local `codex` (`TRANSNAVI_TRANSLATE_LANE=agy` switches to `agy`). Links and citations split a sentence into separately translated pieces, so read the built English page to check it.

## Opening a pull request

You need Node.js 22.12 or later. Fork the repository, create a branch, and run these before you send it:

```sh
npm install
npm run test:data
npm run check
npm run build
```

`npm run dev` does not build the English version, search, or furigana. Use `npm run build && npm run preview` for those.

Keep each pull request to one change.

## Licenses

Code you contribute is published under the [MIT License](LICENSE.md), and text and data under [CC BY-SA 4.0](CONTENT_LICENSE.md). Text or images from other sources need a compatible license or permission.
