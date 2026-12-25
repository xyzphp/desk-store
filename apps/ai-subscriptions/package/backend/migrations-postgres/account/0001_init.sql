CREATE TABLE ai_subscriptions (
    _owner_id BIGINT NOT NULL,
    id VARCHAR(64) NOT NULL,
    name TEXT NOT NULL,
    provider VARCHAR(64) NOT NULL DEFAULT '',
    category VARCHAR(32) NOT NULL DEFAULT 'ai_chat',
    cycle VARCHAR(16) NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('monthly', 'quarterly', 'semiannual', 'yearly')),
    amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
    currency VARCHAR(8) NOT NULL DEFAULT 'USD',
    start_date VARCHAR(10) NOT NULL,
    end_date VARCHAR(10) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'paused', 'canceled')),
    auto_renew SMALLINT NOT NULL DEFAULT 1 CHECK (auto_renew IN (0, 1)),
    payment_method VARCHAR(96) NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    sort_order BIGINT NOT NULL DEFAULT 0,
    revision BIGINT NOT NULL DEFAULT 1,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE INDEX ai_subscriptions_owner_end ON ai_subscriptions (_owner_id, status, end_date);

CREATE TABLE ai_billing_settings (
    _owner_id BIGINT NOT NULL,
    id BIGINT NOT NULL CHECK (id = 1),
    monthly_budget_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_budget_minor >= 0),
    remind_days SMALLINT NOT NULL DEFAULT 7 CHECK (remind_days BETWEEN 0 AND 90),
    rates_json TEXT NOT NULL DEFAULT '{}',
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (_owner_id, id)
);
