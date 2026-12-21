DROP INDEX "alert_events_budget_threshold_day_idx";--> statement-breakpoint
ALTER TABLE "alert_events" ADD COLUMN "period_key" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "alert_events_budget_threshold_period_idx" ON "alert_events" USING btree ("budget_id","threshold_pct","period_key");