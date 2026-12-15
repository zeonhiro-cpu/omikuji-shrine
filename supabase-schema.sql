-- 1) 下の YOUR_ADMIN_EMAIL を管理者のメールアドレスに置き換えて実行
-- 2) Supabase Dashboard > SQL Editor で全体を実行
create table if not exists public.app_settings (
  id integer primary key check (id = 1),
  results jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, results)
values (1, '[
  {"name":"大吉","probability":150},
  {"name":"中吉","probability":250},
  {"name":"小吉","probability":250},
  {"name":"吉","probability":250},
  {"name":"末吉","probability":100}
]'::jsonb)
on conflict (id) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "Public can read omikuji settings" on public.app_settings;
create policy "Public can read omikuji settings"
on public.app_settings for select
to anon, authenticated
using (true);

drop policy if exists "Only designated admin can update settings" on public.app_settings;
create policy "Only designated admin can update settings"
on public.app_settings for update
to authenticated
using ((auth.jwt() ->> 'email') = 'YOUR_ADMIN_EMAIL')
with check ((auth.jwt() ->> 'email') = 'YOUR_ADMIN_EMAIL');

-- 新しい行の追加・削除はフロント画面から行わず、既存の1行のJSON設定を更新します。

-- テーブル操作権限（実際の更新可否は上記RLSポリシーでも制限されます）
grant select on public.app_settings to anon, authenticated;
grant update on public.app_settings to authenticated;
