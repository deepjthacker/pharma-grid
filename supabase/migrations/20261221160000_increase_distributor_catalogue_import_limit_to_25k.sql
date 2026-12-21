alter table public.distributor_catalogue_import_sessions
  drop constraint if exists distributor_catalogue_import_sessions_total_rows_check;

alter table public.distributor_catalogue_import_sessions
  add constraint distributor_catalogue_import_sessions_total_rows_check
  check (total_rows >= 1 and total_rows <= 25000);
