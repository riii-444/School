# 全員で共有できるようにする手順(Supabase + GitHub Pages)

GitHub Pages は「ページを表示するだけ」の場所なので、送られた意見を保存できません。
そこで、無料で使えるデータベース **Supabase** に保存します。
つなぐと、どのブラウザ・どの端末から送っても、先生側の画面に同じ意見が届きます。

所要時間の目安:30分

---

## 1. Supabase のプロジェクトを作る

1. https://supabase.com にアクセスして、GitHub アカウントなどで登録(無料)
2. **New project** をクリック
   - Name: `yourvoice`(何でもOK)
   - Database Password: 長いパスワードを設定(控えておく)
   - Region: **Northeast Asia (Tokyo)**
3. 数分待つと作成されます

## 2. データベースの仕組みを入れる

1. 左メニューの **SQL Editor** → **New query**
2. `schema.sql` の中身を **全部コピーして貼り付け** → **Run**
3. 「Success」と出れば完了(何度実行しても壊れません)

> **前の版の `schema.sql` をすでに実行している場合**(受付番号が `YV-1001` 形式だった版)は、
> 仕組みが変わったので、先に下の「作り直し用SQL」を実行してから、新しい `schema.sql` を実行してください。
> **今までに投稿されたデータは消えます**(先生のアカウント設定 `staff` は残ります)。
> ```sql
> drop table if exists public.likes, public.reviews, public.suggestion_private, public.suggestions,
>                      public.app_counter, public.app_secret, public.pw_attempts cascade;
> drop sequence if exists public.suggestion_no_seq;
> ```

## 3. 先生・生徒会のアカウントを作る

### 3-1. 誰でも勝手に登録できないようにする
**Authentication → Sign In / Providers**(または Settings)で
**「Allow new users to sign up」をオフ** にして保存。

### 3-2. アカウントを作る
**Authentication → Users → Add user → Create new user**

- Email と Password を入力
- **「Auto Confirm User」にチェック** を入れて作成
- 生徒会・教頭・校長・教育委員会・管理者の分を作る(合計5人分)
- パスワードは長く、使い回しでないものにしてください

### 3-3. 役職を割り当てる
**SQL Editor** で、下を **メールアドレスと役職を書き換えて** 実行します。

```sql
insert into public.staff (user_id, role)
select id, '生徒会' from auth.users where email = 'seito@example.com';

insert into public.staff (user_id, role)
select id, '教頭' from auth.users where email = 'kyoto@example.com';

insert into public.staff (user_id, role)
select id, '校長' from auth.users where email = 'kocho@example.com';

insert into public.staff (user_id, role)
select id, '教育委員会' from auth.users where email = 'iinkai@example.com';

insert into public.staff (user_id, role)
select id, '管理者' from auth.users where email = 'admin@example.com';
```

役職は **生徒会 / 教頭 / 校長 / 教育委員会 / 管理者** のどれかを、この表記のとおりに書いてください。
(役職を変えたいとき: `update public.staff set role = '教頭' where user_id = (select id from auth.users where email = '...');`)

> 管理者は「審査」はできません。クラス・出席番号・氏名の確認、公開文の編集、削除、CSV書き出しができます。

## 4. サイトとつなぐ

1. Supabase の **Project Settings → API** を開く
2. 次の2つを、`config.js` に貼る

```js
window.YV_CONFIG = {
  supabaseUrl: 'https://xxxxxxxxxxxx.supabase.co',   // Project URL
  supabaseAnonKey: 'eyJhbGciOi....'                  // anon public キー
};
```

> ⚠ **`service_role` キーは絶対に書かないでください**(全データを操作できる鍵です)。
> `anon public` キーは公開されても大丈夫な設計です。データを守っているのは、手順2で入れたDB側の権限です。

## 5. GitHub にアップロードして公開する

リポジトリに次のファイルを置きます(`schema.sql` と `SETUP.md` は置いても置かなくても動きます)。

```
index.html   teacher.html   style.css   app.js   config.js   check.html
```

GitHub Pages を使うには、リポジトリの **Settings → Pages → Branch: main / (root)** で公開します。

> すでにある学校サイトの `index.html` / `teacher.html` と同じ名前なので、**上書きされます**。
> 残したい場合は、先に別のフォルダかブランチに退避してください。

## 6. 動作確認

1. 生徒側(`index.html`)で、自分で決めたパスワードと一緒に意見を送る → 受付番号(1, 2, 3…)が出る
2. **別のブラウザ(またはスマホ)** で `teacher.html` を開き、生徒会のメールアドレスでログイン
3. 送った意見が「承認待ち」に出ていれば成功
   (生徒側の「進捗確認」では、決めたパスワードだけを入力すると進み具合が見えます。受付番号は要りません)
4. 承認 → 教頭 → 校長 → 教育委員会 の順にログインして承認すると、成立掲示板に載ります
   (管理者で「公開用の文章」を確認して掲載ONにすると、公開ページに出ます)

---

## うまくつながらないとき(接続チェック)

`check.html` もリポジトリに置いて、`https://(あなたのサイト)/check.html` を開き、**「チェックを始める」** を押してください。
どこで止まっているかが、画面に出ます。

| 出た結果 | 意味 | 直し方 |
|---|---|---|
| ① URL が ✕ | `config.js` の `supabaseUrl` の形が違う | `https://(英数字).supabase.co` だけにする(後ろに `/rest/v1/` などを付けない) |
| ② キーが ✕ / 「secret キー」 | キーが空、または違うキーを入れている | `anon`(`eyJ…`)または `publishable`(`sb_publishable_…`)を入れる。**`secret` は絶対に入れない** |
| ④ に「schema.sql がまだ実行されていない」 | データベースの設定が入っていない | `schema.sql` を SQL Editor で実行する |
| ④ に「キーが合っていない」 | キーの貼り間違い | Supabase の API 画面から、もう一度コピーする |
| ③④ が ✓ なのに画面が動かない | 古い `config.js` / `app.js` がブラウザに残っている | ページを再読み込みする。直らなければ、プライベートブラウズで開く |

ファイルを入れ替えたあとは、GitHub Pages に反映されるまで **数分** かかります。

---

## 知っておいてほしいこと

- **Supabase の無料プランは、約1週間アクセスがないと一時停止されます。**
  長期休み明けに動かなくなっていたら、Supabase のダッシュボードで **Restore project** を押してください。
  続けて使うなら有料プラン(月25ドル〜)も検討してください。
- **いたずら・連続投稿への対策は入っていません。** 公開前に先生が確認する仕組みなので、
  勝手に公開されることはありませんが、大量に送られると審査画面が埋まります。必要になったら対策を足せます。
- **いいねは端末ごとに1回** です。ブラウザのデータを消すと、もう一度押せてしまいます(簡易的な仕組みです)。
## 受付番号とパスワードのしくみ

- **受付番号** は、受け付けた順の連番です(1, 2, 3…)。途中で投稿が失敗しても、番号は飛びません。
  先生が投稿を削除した場合は、その番号だけ欠けます。公開ページには出ません。
- **パスワード** は、生徒が投稿するときに自分で決めます。進捗確認では、このパスワードだけを入力します。
  - 6文字以上。大文字・小文字・全角・半角は区別しません(`Apple` と `ａｐｐｌｅ` は同じ扱い)。
  - 他の人と同じパスワードは使えません(誰がどのパスワードを使っているかは、先生にも分かりません)。
  - `123456` や `password` のような、かんたんすぎるものは使えません。
  - データベースには **元のパスワードは残りません**(ハッシュだけ)。忘れても、先生にも調べられません。
- **パスワードだけで探す仕組みなので、他の人に当てられると意見の中身を見られてしまいます。**
  そのため、生徒には名前・誕生日・「1234」などを避けるよう、画面で案内しています。
  また、パスワードの当てずっぽうが **5分間に60回** 失敗すると、全員の進捗確認を数分間止めます。
  (止めている間は、本人でも確認できなくなります。5分たつと自動で戻ります。)
  この回数は `schema.sql` の `_throttle_check` で変えられます。
- 同じ人が2件目を送るときは、**別のパスワード** が必要です。
- **生徒の個人情報を扱うので、実際に使う前に学校のルール(情報管理・個人情報の取り扱い)を管理職に確認してください。**
  クラス・出席番号・氏名の入力は任意にしてあります。
- 先生用アカウントのパスワードを共有しない・離席時はログアウトする、を徹底してください。
