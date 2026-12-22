-- Minimal schema for exercising the queue migration in an isolated test database.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
create table public.user_roles(user_id uuid,role text);
create table public.distributor_catalogue_import_sessions(id uuid primary key);
create table public.distributor_catalogue_import_rows(
  id uuid primary key,session_id uuid references public.distributor_catalogue_import_sessions(id),
  row_number integer,product_name text,decision text,selected_product_id uuid
);
create table public.catalogue_ai_research_runs(
  id uuid primary key default gen_random_uuid(),import_row_id uuid references public.distributor_catalogue_import_rows(id)
);
insert into auth.users values ('00000000-0000-0000-0000-000000000001');
insert into public.user_roles values ('00000000-0000-0000-0000-000000000001','admin');
insert into public.distributor_catalogue_import_sessions values ('00000000-0000-0000-0000-000000000002');
insert into public.distributor_catalogue_import_rows values
  ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002',1,'Product A',null,null),
  ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002',2,'Product B',null,null);

create table public.products(id uuid primary key,name text not null,is_published boolean not null);
insert into public.products values
 ('00000000-0000-0000-0000-000000000011','AL-PHA 500',true),
 ('00000000-0000-0000-0000-000000000012','ALPHA 500',false),
 ('00000000-0000-0000-0000-000000000013','BETA 500',true);
