-- PostgREST 14 can retry explicit SQLSTATE 40001 forever. These reviewed
-- optimistic-version/business-state conflicts are final HTTP 409 responses,
-- not transient PostgreSQL serialization failures. Preserve current function
-- bodies and all existing authorization, owner, ACL and configuration metadata.
-- Studio's independent migration covers its RPCs and private lease helpers.
do $migration$
declare
  signature text;
  target oid;
  definition text;
  replacement text;
  before_metadata jsonb;
  after_metadata jsonb;
  before_body text;
  after_body text;
  conflict_pattern constant text := '(errcode[[:space:]]*=[[:space:]]*)''40001''';
  targets constant text[] := array[
    'commerce_internal.configure_new_usdc_gateway(integer,jsonb,text)',
    'commerce_internal.issue_repeat_invoice(uuid)',
    'commerce_internal.validate_membership_checkout(jsonb)',
    'commerce_internal.validate_referral(uuid,text,jsonb)',
    'public.commerce_admin_command(text,jsonb,text)',
    'public.commerce_admin_edit_shipping(uuid,integer,jsonb,text)',
    'public.commerce_admin_fulfill_order(uuid,jsonb)',
    'public.commerce_admin_record_bank_payment(uuid,jsonb)',
    'public.commerce_configure_native_gateway(jsonb,text)',
    'public.commerce_configure_polygon_usdc_gateway(jsonb,text)',
    'public.commerce_configure_pure_gateway(jsonb,text)',
    'public.commerce_configure_rampex_gateway(jsonb,text)',
    'public.commerce_fulfillment_admin(uuid,jsonb)',
    'public.commerce_fulfillment_release_lotus(uuid,uuid)',
    'public.commerce_fulfillment_sync(uuid,uuid,jsonb)',
    'public.commerce_manual_pilot_save(uuid,jsonb)',
    'public.commerce_provider_command(text,jsonb,text)',
    'public.commerce_record_partner_payout(uuid,uuid,integer,text,text)',
    'public.commerce_refund_balance_order(uuid,integer,text)',
    'public.commerce_save_receiving_draft(jsonb,text)',
    'public.commerce_supplier_save(uuid,uuid,jsonb)',
    'public.enterprise_update_customer_request(uuid,integer,text,text,text,text,text)',
    'public.pure_admin_manage_team_account(text,uuid,integer,text,text,text)',
    'public.pure_admin_shipping_preferences_save(text,integer,jsonb)',
    'public.pure_repeat_choose_payment(uuid,uuid,uuid,integer,integer,jsonb)',
    'public.pure_repeat_manage(uuid,uuid,text,integer)',
    'public.pure_repeat_save(uuid,uuid,text,jsonb,text,integer)',
    'public.pure_stock_command(uuid,jsonb,text)'
  ];
begin
  foreach signature in array targets loop
    target := to_regprocedure(signature);
    if target is null then
      raise exception 'Missing reviewed conflict function: %', signature;
    end if;
    select pg_get_functiondef(p.oid), to_jsonb(p) - 'prosrc', p.prosrc
      into definition, before_metadata, before_body
      from pg_proc p where p.oid = target and p.prokind = 'f';
    if definition is null or not (before_body ~* conflict_pattern or before_body ~* '(errcode[[:space:]]*=[[:space:]]*)''PT409''') then
      raise exception 'Unexpected reviewed conflict function body: %', signature;
    end if;
    replacement := regexp_replace(definition, conflict_pattern, '\1''PT409''', 'gi');
    if replacement <> definition then execute replacement; end if;
    select to_jsonb(p) - 'prosrc', p.prosrc into after_metadata, after_body
      from pg_proc p where p.oid = target;
    if before_metadata is distinct from after_metadata then
      raise exception 'Conflict migration changed function metadata: %', signature;
    end if;
    if after_body is distinct from regexp_replace(before_body, conflict_pattern, '\1''PT409''', 'gi')
       or position('40001' in after_body) > 0 then
      raise exception 'Conflict migration changed unexpected function content: %', signature;
    end if;
  end loop;
end;
$migration$;
