-- V4-PM-001: ゴール起点カレンダープランニング
-- goal_id は 20260705_plan_feature.sql で追加済み
-- status・detail の2カラムを追加する

ALTER TABLE calendar_events
  ADD COLUMN status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'skipped')),
  ADD COLUMN detail TEXT;

-- goal_id + date の複合インデックス（既存の user_id, date インデックスを補完）
CREATE INDEX idx_calendar_goal ON calendar_events(user_id, goal_id, date);
