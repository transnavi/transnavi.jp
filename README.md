# とらんすナビ

日本のトランスジェンダー情報ウィキ。公開ドメインは <https://transnavi.jp> です。

## 目的

とらんすナビは、日本で暮らすトランスジェンダー、ノンバイナリー、Xジェンダー、ジェンダーを探索中の人と、その支援者のためのオープンアクセス情報サイトです。

医療、法律、生活、地域情報を日本語中心に整理し、英語・中国語などの豊富な外部資料にも接続します。

## 技術スタック

- Astro
- Cloudflare Workers
- Cloudflare Wrangler

将来的に、GitHubを使わない提案フォーム、レビュー画面、リソース投稿機能を追加します。

情報の送り方と編集の手順は[CONTRIBUTING.md](CONTRIBUTING.md)にあります。

## 開発

Node.js 22.12以上が必要です。

```sh
npm install
npm run dev
```

`npm run dev`では英語版、検索、ふりがなが作られません。これらは`npm run build && npm run preview`で確認します。

## ビルド

```sh
npm run build
```

英語版は、コミット済みの翻訳カタログから`/en/`以下に作られます。日本語の本文やデータを変えて訳が足りなくなるとビルドが失敗するので、先にカタログを更新します。更新には手元の`codex`を使います（`TRANSNAVI_TRANSLATE_LANE=agy`で`agy`に切り替え）。

```sh
npm run translate:en
npm run build
```

## ライセンス

コードは [MIT License](LICENSE.md) で公開します。

本文、記事、掲載情報、説明文などのコンテンツは [CC BY-SA 4.0](CONTENT_LICENSE.md) で公開します。
