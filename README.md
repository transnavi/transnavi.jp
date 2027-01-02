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

## 開発

```sh
npm install
npm run dev
```

## ビルド

```sh
npm run build
```

英語版は `/en/` 以下に静的生成されます。翻訳カタログはページ・データ種別ごとに `src/i18n/en/` 以下へ分割して管理しています。日本語の本文やデータを変更したときは、翻訳カタログを更新してからビルドします（`TRANSNAVI_TRANSLATE_LANE` で `codex` / `agy` / `command` を切り替えられます）。

```sh
npm run translate:en
npm run build
```

## ライセンス

コードは [MIT License](LICENSE.md) で公開します。

本文、記事、掲載情報、説明文などのコンテンツは [CC BY-SA 4.0](CONTENT_LICENSE.md) で公開します。
