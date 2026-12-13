-- =====================================================================
-- YOUR VOICE(声の架け橋) Supabase 用スキーマ
-- Supabase の「SQL Editor」に全部貼り付けて Run してください。
-- 何度実行しても壊れないように書いてあります(再実行OK)。
--
-- 設計の考え方
--  ・テーブルには誰も直接アクセスできません(RLS有効・権限なし)。
--  ・生徒側は「関数(RPC)」経由でだけ、決められたことができます。
--  ・クラス/出席番号/氏名は別テーブルに分け、管理者の関数だけが返します。
--  ・進捗確認用のパスワードは、生徒が自分で決めます。ハッシュ化して保存します
--    (DBを見ても元のパスワードは分かりません)。受付番号は入力不要です。
--  ・パスワードは他の人と重複できません。総当たりで探られないよう、失敗が続くと一時的に止めます。
--  ・受付番号は 1,2,3… と受け付けた順の連番です(欠番が出ません)。
--  ・承認の順番(生徒会→教頭→校長→教育委員会)はDB側で強制します。
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- テーブル ----------
-- 受付番号の数え上げ用(1行だけ)。投稿が失敗したときは巻き戻るので、番号は欠けません
create table if not exists public.app_counter (
  id boolean primary key default true check (id),
  n  int not null default 0
);
insert into public.app_counter default values on conflict do nothing;

-- パスワードのハッシュに混ぜる秘密の文字列(このDBだけの値。自動で作られます)
create table if not exists public.app_secret (
  id     boolean primary key default true check (id),
  pepper text not null default encode(extensions.gen_random_bytes(16), 'hex')
);
insert into public.app_secret default values on conflict do nothing;

-- 進捗確認のしつこい試行を数える用
create table if not exists public.pw_attempts (
  at timestamptz not null default now()
);

create table if not exists public.suggestions (
  id              uuid primary key default gen_random_uuid(),
  no              int  not null unique,
  pw_hash         text not null unique,
  subject         text not null check (char_length(subject) between 1 and 60),
  category        text not null,
  body            text not null check (char_length(body) between 1 and 2000),
  public_subject  text not null,
  public_body     text not null,
  public_consent  boolean not null default false,   -- 投稿者が公開に同意したか
  pub_ok          boolean not null default false,   -- 先生が確認して公開OKにしたか
  stage           int  not null default 0 check (stage between 0 and 3),
  result          text not null default 'pending' check (result in ('pending','approved','rejected')),
  likes           int  not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.suggestion_private (
  suggestion_id uuid primary key references public.suggestions(id) on delete cascade,
  grade text, cls text, num text, name text
);

create table if not exists public.reviews (
  id            bigint generated always as identity primary key,
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  role          text not null,
  action        text not null check (action in ('approve','reject')),
  note          text not null default '',
  at            timestamptz not null default now()
);

create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role    text not null check (role in ('生徒会','教頭','校長','教育委員会','管理者'))
);

create table if not exists public.likes (
  suggestion_id uuid not null references public.suggestions(id) on delete cascade,
  client_id     text not null,
  primary key (suggestion_id, client_id)
);

-- テーブルへの直接アクセスを全面禁止(関数経由でのみ操作可能)
alter table public.app_counter        enable row level security;
alter table public.app_secret         enable row level security;
alter table public.pw_attempts        enable row level security;
alter table public.suggestions        enable row level security;
alter table public.suggestion_private enable row level security;
alter table public.reviews            enable row level security;
alter table public.staff              enable row level security;
alter table public.likes              enable row level security;
revoke all on public.app_counter, public.app_secret, public.pw_attempts,
              public.suggestions, public.suggestion_private, public.reviews, public.staff, public.likes from anon, authenticated;

-- ---------- 内部ヘルパー ----------
create or replace function public.staff_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.staff where user_id = auth.uid()
$$;

create or replace function public._reviews_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('role', role, 'action', action, 'text', note, 'at', at)
                            order by at, id), '[]'::jsonb)
  from public.reviews where suggestion_id = p_id
$$;
revoke all on function public._reviews_json(uuid) from public, anon, authenticated;

-- ---------- 生徒向け(誰でも) ----------

-- パスワードの正規化(全角→半角、大文字→小文字、前後の空白除去)とハッシュ
create or replace function public._pw_norm(p text)
returns text language sql immutable set search_path = public as $$
  select lower(btrim(normalize(coalesce(p, ''), NFKC)))
$$;
revoke all on function public._pw_norm(text) from public, anon, authenticated;

create or replace function public._pw_hash(p text)
returns text language sql stable security definer set search_path = public, extensions as $$
  select encode(digest((select pepper from public.app_secret) || public._pw_norm(p), 'sha256'), 'hex')
$$;
revoke all on function public._pw_hash(text) from public, anon, authenticated;

-- パスワードの条件チェック(問題があれば、その説明文を返す。OKなら空文字)
create or replace function public._pw_problem(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when char_length(public._pw_norm(p)) < 6  then 'パスワードは6文字以上にしてください。'
    when char_length(public._pw_norm(p)) > 50 then 'パスワードは50文字以内にしてください。'
    when public._pw_norm(p) ~ '^(.)\1+$'
      or public._pw_norm(p) = any (array['123456','1234567','12345678','123456789','1234567890','password','passw0rd',
         'qwerty','qwerty123','abcdef','abcdefg','abc123','111111','000000','654321','123123','iloveyou','admin123','11111111','00000000'])
      then 'かんたんすぎるパスワードです。他の人に推測されにくいものにしてください。'
    else '' end
$$;
revoke all on function public._pw_problem(text) from public, anon, authenticated;

-- 失敗が続いたら一時停止(5分間に失敗が60回以上 → 全体で一時的に受け付けない)
create or replace function public._throttle_check()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.pw_attempts where at < now() - interval '1 hour';
  if (select count(*) from public.pw_attempts where at > now() - interval '5 minutes') >= 60 then
    raise exception 'アクセスが集中しています。しばらく時間をおいてから、もう一度お試しください。';
  end if;
end $$;
revoke all on function public._throttle_check() from public, anon, authenticated;


-- 意見を投稿する。受付番号(連番)を返す。パスワードが使えない場合は ok=false と理由を返す
drop function if exists public.submit_suggestion(text,text,text,text,text,text,text,boolean);
create or replace function public.submit_suggestion(
  p_subject text, p_category text, p_body text,
  p_grade text, p_cls text, p_num text, p_name text, p_consent boolean, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_no   int;
  v_id   uuid;
  v_prob text;
begin
  p_subject := btrim(coalesce(p_subject, ''));
  p_body    := btrim(coalesce(p_body, ''));
  if char_length(p_subject) not between 1 and 60 then
    raise exception 'タイトルは1〜60文字で入力してください。';
  end if;
  if char_length(p_body) not between 1 and 2000 then
    raise exception '内容は1〜2000文字で入力してください。';
  end if;
  if p_category is null or p_category not in
     ('学校設備・環境','授業・学習','校則・制服','行事・部活動','学校生活','その他') then
    raise exception 'カテゴリが正しくありません。';
  end if;

  v_prob := public._pw_problem(p_password);
  if v_prob <> '' then
    return jsonb_build_object('ok', false, 'reason', 'weak', 'message', v_prob);
  end if;

  perform public._throttle_check();
  if exists (select 1 from public.suggestions where pw_hash = public._pw_hash(p_password)) then
    insert into public.pw_attempts default values;      -- 他人のパスワードを探る試行かもしれないので数える
    return jsonb_build_object('ok', false, 'reason', 'taken',
                              'message', 'このパスワードはすでに使われています。別のパスワードにしてください。');
  end if;

  begin
    update public.app_counter set n = n + 1 where id returning n into v_no;
    insert into public.suggestions(no, pw_hash, subject, category, body, public_subject, public_body, public_consent)
    values (v_no, public._pw_hash(p_password), p_subject, p_category, p_body,
            p_subject, p_body, coalesce(p_consent, false))
    returning id into v_id;
  exception when unique_violation then                    -- ほぼ同時に同じパスワードが入った場合
    return jsonb_build_object('ok', false, 'reason', 'taken',
                              'message', 'このパスワードはすでに使われています。別のパスワードにしてください。');
  end;

  if coalesce(p_grade,'') <> '' or coalesce(p_cls,'') <> '' or coalesce(p_num,'') <> '' or coalesce(p_name,'') <> '' then
    insert into public.suggestion_private(suggestion_id, grade, cls, num, name)
    values (v_id, left(btrim(coalesce(p_grade,'')), 10), left(btrim(coalesce(p_cls,'')), 10),
            left(btrim(coalesce(p_num,'')), 10), left(btrim(coalesce(p_name,'')), 30));
  end if;

  return jsonb_build_object('ok', true, 'no', v_no);
end $$;

-- パスワードだけで、自分の意見の状況を見る(一致しなければ null)
drop function if exists public.track_suggestion(text,text);
create or replace function public.track_suggestion(p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare s public.suggestions;
begin
  perform public._throttle_check();
  select * into s from public.suggestions where pw_hash = public._pw_hash(p_password);
  if not found then
    insert into public.pw_attempts default values;
    return null;
  end if;
  return jsonb_build_object(
    'id', s.id, 'no', s.no, 'subject', s.subject, 'category', s.category, 'body', s.body,
    'public_subject', s.public_subject, 'public_body', s.public_body,
    'public_consent', s.public_consent, 'pub_ok', s.pub_ok,
    'stage', s.stage, 'result', s.result, 'likes', s.likes,
    'created_at', s.created_at, 'comments', public._reviews_json(s.id));
end $$;

-- 公開ページ用の一覧(公開許可+先生の確認済みだけ。個人情報・元の文章は含まない)
create or replace function public.public_suggestions()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'category', s.category,
      'public_subject', s.public_subject, 'public_body', s.public_body,
      'stage', s.stage, 'result', s.result, 'likes', s.likes,
      'created_at', s.created_at, 'comments', public._reviews_json(s.id))
    order by s.created_at desc), '[]'::jsonb)
  from public.suggestions s
  where s.public_consent and s.pub_ok
$$;

-- いいね(端末ごとに1回。もう一度押すと取り消し)
create or replace function public.toggle_like(p_id uuid, p_client text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_on boolean; v_likes int;
begin
  if p_client is null or char_length(p_client) not between 8 and 64 then
    raise exception '端末の識別子が正しくありません。';
  end if;
  perform 1 from public.suggestions where id = p_id and public_consent and pub_ok;
  if not found then raise exception '対象の意見が見つかりません。'; end if;

  delete from public.likes where suggestion_id = p_id and client_id = p_client;
  if found then
    update public.suggestions set likes = greatest(likes - 1, 0) where id = p_id returning likes into v_likes;
    v_on := false;
  else
    insert into public.likes(suggestion_id, client_id) values (p_id, p_client);
    update public.suggestions set likes = likes + 1 where id = p_id returning likes into v_likes;
    v_on := true;
  end if;
  return jsonb_build_object('on', v_on, 'likes', v_likes);
end $$;

-- ---------- 教員向け(ログイン済み+staff登録済みのみ) ----------

-- 全件の一覧。クラス・出席番号・氏名は「管理者」にだけ含まれる
create or replace function public.staff_suggestions()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := public.staff_role();
begin
  if r is null then raise exception '権限がありません。'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'no', s.no, 'subject', s.subject, 'category', s.category, 'body', s.body,
        'public_subject', s.public_subject, 'public_body', s.public_body,
        'public_consent', s.public_consent, 'pub_ok', s.pub_ok,
        'stage', s.stage, 'result', s.result, 'likes', s.likes,
        'created_at', s.created_at, 'updated_at', s.updated_at,
        'comments', public._reviews_json(s.id),
        'grade', p.grade,
        'cls',  case when r = '管理者' then p.cls  end,
        'num',  case when r = '管理者' then p.num  end,
        'name', case when r = '管理者' then p.name end)
      order by s.created_at desc), '[]'::jsonb)
    from public.suggestions s
    left join public.suggestion_private p on p.suggestion_id = s.id);
end $$;

-- 審査(承認 or 不成立)。いまの担当の役職の人だけが実行できる
create or replace function public.review_suggestion(p_id uuid, p_action text, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r     text := public.staff_role();
  route text[] := array['生徒会','教頭','校長','教育委員会'];
  s     public.suggestions;
begin
  if r is null or r = '管理者' then raise exception '審査の権限がありません。'; end if;
  if p_action is null or p_action not in ('approve','reject') then raise exception '操作が正しくありません。'; end if;
  select * into s from public.suggestions where id = p_id for update;
  if not found then raise exception '意見が見つかりません。'; end if;
  if s.result <> 'pending' or route[s.stage + 1] <> r then
    raise exception 'この意見は現在あなたの担当ではありません。';
  end if;
  p_text := btrim(coalesce(p_text, ''));
  if p_action = 'reject' and p_text = '' then raise exception '不成立にする場合は理由を入力してください。'; end if;
  if char_length(p_text) > 1000 then raise exception 'コメントは1000文字以内にしてください。'; end if;

  insert into public.reviews(suggestion_id, role, action, note) values (p_id, r, p_action, p_text);
  if p_action = 'reject' then
    update public.suggestions set result = 'rejected', updated_at = now() where id = p_id;
  elsif s.stage >= 3 then
    update public.suggestions set result = 'approved', updated_at = now() where id = p_id;
  else
    update public.suggestions set stage = stage + 1, updated_at = now() where id = p_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 公開用の文章と、公開してよいかの設定
create or replace function public.set_public(p_id uuid, p_subject text, p_body text, p_pub_ok boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r     text := public.staff_role();
  route text[] := array['生徒会','教頭','校長','教育委員会'];
  s     public.suggestions;
begin
  if r is null then raise exception '権限がありません。'; end if;
  select * into s from public.suggestions where id = p_id for update;
  if not found then raise exception '意見が見つかりません。'; end if;
  if r <> '管理者' and not (s.result = 'pending' and route[s.stage + 1] = r) then
    raise exception 'この意見は現在あなたの担当ではありません。';
  end if;
  p_subject := btrim(coalesce(p_subject, ''));
  p_body    := btrim(coalesce(p_body, ''));
  if p_subject = '' or p_body = '' then raise exception '公開用のタイトルと本文を入力してください。'; end if;
  if char_length(p_subject) > 60 or char_length(p_body) > 2000 then raise exception '文字数が多すぎます。'; end if;
  if coalesce(p_pub_ok, false) and not s.public_consent then
    raise exception '投稿者の公開許可がないため掲載できません。';
  end if;
  update public.suggestions
     set public_subject = p_subject, public_body = p_body,
         pub_ok = coalesce(p_pub_ok, false), updated_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- 投稿の削除(管理者のみ)
create or replace function public.delete_suggestion(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if public.staff_role() is distinct from '管理者' then raise exception '管理者のみ実行できます。'; end if;
  delete from public.suggestions where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 関数の実行権限 ----------
revoke all on function public.staff_role()                                                         from public;
revoke all on function public.submit_suggestion(text,text,text,text,text,text,text,boolean,text)  from public;
revoke all on function public.track_suggestion(text)                                               from public;
revoke all on function public.public_suggestions()                                                 from public;
revoke all on function public.toggle_like(uuid,text)                                               from public;
revoke all on function public.staff_suggestions()                                                  from public;
revoke all on function public.review_suggestion(uuid,text,text)                                    from public;
revoke all on function public.set_public(uuid,text,text,boolean)                                   from public;
revoke all on function public.delete_suggestion(uuid)                                              from public;

grant execute on function public.submit_suggestion(text,text,text,text,text,text,text,boolean,text) to anon, authenticated;
grant execute on function public.track_suggestion(text)                                        to anon, authenticated;
grant execute on function public.public_suggestions()                                          to anon, authenticated;
grant execute on function public.toggle_like(uuid,text)                                        to anon, authenticated;
grant execute on function public.staff_role()                                                  to authenticated;
grant execute on function public.staff_suggestions()                                           to authenticated;
grant execute on function public.review_suggestion(uuid,text,text)                             to authenticated;
grant execute on function public.set_public(uuid,text,text,boolean)                            to authenticated;
grant execute on function public.delete_suggestion(uuid)                                       to authenticated;
