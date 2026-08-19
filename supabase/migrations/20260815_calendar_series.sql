-- 定期予定シリーズ対応：同一シリーズの予定を series_id でリンク
-- series_id が null = 単発イベント、UUID = 定期シリーズの1インスタンス

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS series_id UUID,
  ADD COLUMN IF NOT EXISTS recurrence_label TEXT;

-- シリーズ検索用インデックス
CREATE INDEX IF NOT EXISTS idx_calendar_events_series
  ON public.calendar_events(series_id)
  WHERE series_id IS NOT NULL;
