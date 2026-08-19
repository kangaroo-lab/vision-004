-- V4-UX-006: アカウント永続化・オンボーディング完了制御
-- onboarding_completed フラグを追加し、完了済みユーザーを/soaへ正しくルーティングする

-- users テーブルに onboarding_completed カラム追加
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE;

-- users テーブルの RLS ポリシー（middleware からの認証済みアクセスを許可）
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE USING (auth.uid() = id);
