CREATE OR REPLACE FUNCTION public.health_cron_last_run(job_name text)
RETURNS timestamptz
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, cron
AS $$
  SELECT max(start_time)
  FROM cron.job_run_details d
  JOIN cron.job j ON j.jobid = d.jobid
  WHERE j.jobname = job_name
    AND d.status = 'succeeded';
$$;

REVOKE ALL ON FUNCTION public.health_cron_last_run(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.health_cron_last_run(text) TO service_role;