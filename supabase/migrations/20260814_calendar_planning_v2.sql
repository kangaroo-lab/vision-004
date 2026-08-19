-- Calendar Planning v2 (2026-08-14)
-- goals.structure / users.weekly_schedule / calendar_events.detail TEXT→jsonb

-- ① goals に structure カラム追加（ゴールの内部構造・期限を保持するjsonb）
ALTER TABLE public.goals
  ADD COLUMN IF NOT EXISTS structure jsonb;

-- ② users に weekly_schedule カラム追加（オンボーディングで一度だけ設定）
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS weekly_schedule jsonb;

-- ③ calendar_events.detail を TEXT → jsonb に変更
--    既存データをnull化してから型変換（detail TEXTは構造化されていない文字列のため）
UPDATE public.calendar_events SET detail = NULL WHERE detail IS NOT NULL;
ALTER TABLE public.calendar_events
  ALTER COLUMN detail TYPE jsonb USING NULL;
