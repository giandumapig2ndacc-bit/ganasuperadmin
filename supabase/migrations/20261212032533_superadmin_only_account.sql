-- Remove old demo/org-admin accounts and provision giandumapig@gmail.com as the sole Super Admin

do $$
declare
  v_gian_id uuid := '22222222-2222-4222-8222-222222222210';
  v_pw text := extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf'));
begin
  delete from public.profiles
  where email in ('alex@systemdesign.io', 'maya@foodmfg.com', 'daniel@hardwaresvc.com', 'priya@toyotadealer.com');

  delete from auth.identities
  where identity_data->>'email' in ('alex@systemdesign.io', 'maya@foodmfg.com', 'daniel@hardwaresvc.com', 'priya@toyotadealer.com');

  delete from auth.users
  where email in ('alex@systemdesign.io', 'maya@foodmfg.com', 'daniel@hardwaresvc.com', 'priya@toyotadealer.com');

  if not exists (select 1 from auth.users where email = 'giandumapig@gmail.com') then
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token,
      is_sso_user, is_anonymous
    ) values (
      '00000000-0000-0000-0000-000000000000', v_gian_id, 'authenticated', 'authenticated',
      'giandumapig@gmail.com', v_pw, now(),
      '{"provider":"email","providers":["email"],"role":"super_admin"}'::jsonb,
      '{"full_name":"Gian Dumapig"}'::jsonb,
      now(), now(), '', '', '', '', false, false
    );

    insert into auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(), v_gian_id,
      jsonb_build_object('sub', v_gian_id::text, 'email', 'giandumapig@gmail.com'),
      'email', v_gian_id::text, now(), now(), now()
    );

    insert into public.profiles (id, email, full_name, role, organization_id)
    values (v_gian_id, 'giandumapig@gmail.com', 'Gian Dumapig', 'super_admin', null);
  end if;
end $$;
