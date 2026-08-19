-- goals に archived カラム追加（rooms/route.ts が既に参照している）
ALTER TABLE public.goals
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;

-- budgets テーブル（domain/[domain]/route.ts が参照）
CREATE TABLE IF NOT EXISTS public.budgets (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  goal_id       uuid        REFERENCES public.goals(id) ON DELETE SET NULL,
  category      text        NOT NULL,
  monthly_limit integer     NOT NULL DEFAULT 0,
  month         text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "budgets_user" ON public.budgets FOR ALL USING (user_id = auth.uid());
CREATE INDEX IF NOT EXISTS budgets_user_month_idx ON public.budgets(user_id, month);

-- transactions テーブル（chat/route.ts + domain/[domain]/route.ts が参照）
CREATE TABLE IF NOT EXISTS public.transactions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  goal_id     uuid        REFERENCES public.goals(id) ON DELETE SET NULL,
  type        text        NOT NULL CHECK (type IN ('income', 'expense')),
  amount      integer     NOT NULL,
  category    text        NOT NULL DEFAULT 'その他',
  description text        NOT NULL DEFAULT '',
  date        date        NOT NULL,
  created_by  text        NOT NULL DEFAULT 'user',
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "transactions_user" ON public.transactions FOR ALL USING (user_id = auth.uid());
CREATE INDEX IF NOT EXISTS transactions_user_date_idx ON public.transactions(user_id, date DESC);

-- financial_profiles テーブル（初期設定値の永続化・他エージェントへの参照用）
CREATE TABLE IF NOT EXISTS public.financial_profiles (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid        NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  monthly_income integer     NOT NULL DEFAULT 0,
  current_savings integer    NOT NULL DEFAULT 0,
  fixed_expenses integer     NOT NULL DEFAULT 0,
  savings_goal   integer     NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.financial_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "fp_user" ON public.financial_profiles FOR ALL USING (user_id = auth.uid());
