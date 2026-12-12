-- Enable Supabase Realtime replication for Super Admin Postgres tables

alter publication supabase_realtime add table
  public.organizations,
  public.products,
  public.org_records,
  public.pipeline_stages,
  public.activity_logs;
