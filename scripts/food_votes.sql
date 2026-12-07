-- ============================================================================
-- CampusOS / USTED NAV - Campus Food Perks votes
-- Run in the Supabase SQL Editor for project mzxmbkulgrehujpvwadt.
-- Table lives in the same schema the app already uses (usted_nav).
-- Clients may only create/update their own vote row (device_id is an
-- unguessable UUID generated on-device). There is deliberately NO select
-- policy for anon/authenticated, so the browser cannot read votes back.
-- The /api/food-stats serverless endpoint reads with the service role key.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS usted_nav;

CREATE TABLE IF NOT EXISTS usted_nav.food_votes (
    device_id TEXT PRIMARY KEY,
    category TEXT NOT NULL CHECK (category IN ('Waakye', 'Kenkey', 'Fried Yam', 'Jollof', 'Indomie')),
    free_extra TEXT NOT NULL CHECK (free_extra IN (
        'Free Egg',
        'Extra Nne3ma (gari, talia, salad)',
        'Free Okro Stew',
        'Free Sausage'
    )),
    spot TEXT NOT NULL DEFAULT '' CHECK (spot IN ('', 'Inside Opoku Ware Hall Canteen', 'Atwima Canteen', 'Main Campus Canteen', 'Autonomy Hall Canteen')),
    ab_group TEXT NOT NULL CHECK (ab_group IN ('pill_group', 'control_group')),
    page TEXT NOT NULL CHECK (page IN ('index', 'map')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_food_votes_category ON usted_nav.food_votes (category, free_extra);
CREATE INDEX IF NOT EXISTS idx_food_votes_spot ON usted_nav.food_votes (spot);
CREATE INDEX IF NOT EXISTS idx_food_votes_created_at ON usted_nav.food_votes (created_at DESC);

ALTER TABLE usted_nav.food_votes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE usted_nav.food_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE usted_nav.food_votes TO anon, authenticated;

DROP POLICY IF EXISTS "Food votes: anon insert own" ON usted_nav.food_votes;
DROP POLICY IF EXISTS "Food votes: anon update own" ON usted_nav.food_votes;

CREATE POLICY "Food votes: anon insert own"
    ON usted_nav.food_votes
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        AND category IN ('Waakye', 'Kenkey', 'Fried Yam', 'Jollof', 'Indomie')
        AND free_extra IN ('Free Egg', 'Extra Nne3ma (gari, talia, salad)', 'Free Okro Stew', 'Free Sausage')
        AND spot IN ('', 'Inside Opoku Ware Hall Canteen', 'Atwima Canteen', 'Main Campus Canteen', 'Autonomy Hall Canteen')
        AND ab_group IN ('pill_group', 'control_group')
        AND page IN ('index', 'map')
    );

CREATE POLICY "Food votes: anon update own"
    ON usted_nav.food_votes
    FOR UPDATE
    TO anon, authenticated
    USING (
        device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    )
    WITH CHECK (
        device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        AND category IN ('Waakye', 'Kenkey', 'Fried Yam', 'Jollof', 'Indomie')
        AND free_extra IN ('Free Egg', 'Extra Nne3ma (gari, talia, salad)', 'Free Okro Stew', 'Free Sausage')
        AND spot IN ('', 'Inside Opoku Ware Hall Canteen', 'Atwima Canteen', 'Main Campus Canteen', 'Autonomy Hall Canteen')
        AND ab_group IN ('pill_group', 'control_group')
        AND page IN ('index', 'map')
    );

-- No SELECT policy for anon/authenticated on purpose: the browser must never
-- read this collection. Aggregates are served by /api/food-stats only.
