-- Dá o perfil MASTER a um login — rode DEPOIS do sql/seguranca.sql.
--
-- Antes, crie o login no painel:
--   Supabase > Authentication > Users > Add user > Create new user
--   Email:    lucas.d@estoque.local      (é o nome "lucas d" convertido; ver js/auth.js)
--   Password: uma senha forte (12+ caracteres)
--   Marque "Auto Confirm User".
--
-- Depois rode isto (troque o e-mail e o nome se usar outros):
insert into public.perfis (id, username, role)
select id, 'lucas d', 'master'
  from auth.users
 where email = 'lucas.d@estoque.local'
on conflict (id) do update set role = 'master', username = excluded.username;

-- Conferir: deve aparecer uma linha com role = master
select username, role from public.perfis;
