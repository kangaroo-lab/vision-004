-- messages テーブルに metadata JSONB カラムを追加
-- 会議ログ（meeting_log）などの付加情報を永続化するため
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS metadata jsonb;
