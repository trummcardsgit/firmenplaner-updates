-- TEST-only dispatch schedule. Do not apply to production.
-- The cron secret is read dynamically from the already service-only config table;
-- no credentials are embedded in the job, source repository or browser.
begin;
select cron.schedule('rhtflow-test-ticket-push','* * * * *',$job$
 select net.http_post(
  url:='https://cpycfxolqpidfjbhhsmr.supabase.co/functions/v1/tp-background-push',
  body:='{"action":"dispatch"}'::jsonb,
  headers:=jsonb_build_object('Content-Type','application/json','x-tp-cron',c.cron_token),
  timeout_milliseconds:=20000
 )
 from public.tp_push_config c
 where c.only_row and exists(select 1 from public.tp_push_subscriptions);
$job$);
commit;
