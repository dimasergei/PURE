-- Hosted QA smoke: DML only, fabricated data, no remote service or money movement.
-- Run after the migration. All fixtures and role changes roll back.
begin;
do $$
declare
 bank_partner uuid:=gen_random_uuid(); crypto_partner uuid:=gen_random_uuid();
 bank_invoice uuid:=gen_random_uuid(); crypto_invoice uuid:=gen_random_uuid();
 bank_batch uuid:=gen_random_uuid(); crypto_batch uuid:=gen_random_uuid();
 bank_reference text:='qa-bank-'||gen_random_uuid()::text;
 result jsonb; replay jsonb; proof jsonb; tx text; crypto_reference text;
 relation_name text; function_name text; start_time timestamptz;
begin
 execute 'set local role service_role';
 perform public.commerce_join_partner(bank_partner,'QA-'||upper(substr(bank_partner::text,1,8)),'partner-2026-12-v2');
 perform public.commerce_join_partner(crypto_partner,'QA-'||upper(substr(crypto_partner::text,1,8)),'partner-2026-12-v2');
 execute 'reset role';
 insert into public.commerce_partner_banks(partner_id,encrypted_details,bank_name,account_type,country,last4)
 values(bank_partner,'qa-only-envelope-'||repeat('x',80),'QA bank','checking','US','1234');
 insert into public.commerce_invoices(id,customer_id,customer_email,customer_name,kind,request_digest,request_data,status,currency)
 values(bank_invoice,gen_random_uuid(),'qa-bank@example.invalid','QA bank payout','goods',repeat('a',64),'{}'::jsonb,'delivered','USD'),
       (crypto_invoice,gen_random_uuid(),'qa-usdc@example.invalid','QA crypto payout','goods',repeat('b',64),'{}'::jsonb,'delivered','USD');
 insert into public.commerce_partner_commissions(invoice_id,partner_id,basis_cents,rate_bps,amount_cents,status,eligible_at)
 values(bank_invoice,bank_partner,200000,1000,20000,'eligible',now()-interval '1 second'),
       (crypto_invoice,crypto_partner,5000000,1000,500000,'eligible',now()-interval '1 second');
 execute 'set local role service_role';
 result:=public.commerce_prepare_partner_payout(bank_batch,bank_partner,'bank',null);
 if result->>'status' is distinct from 'prepared' or (result->>'amount_cents')::integer is distinct from 20000 then
  raise exception 'QA bank preparation failed';
 end if;
 begin
  perform public.commerce_start_partner_payout(bank_batch,99);
  raise exception 'QA stale version was accepted' using errcode='22000';
 exception when sqlstate 'PT409' then null;
 end;
 result:=public.commerce_start_partner_payout(bank_batch,1);
 if result->>'status' is distinct from 'processing' then raise exception 'QA bank start failed'; end if;
 result:=public.commerce_complete_partner_payout(bank_batch,2,bank_reference,'{"type":"bank_manual","funds_sent":true}'::jsonb,'server:qa-fixture');
 replay:=public.commerce_complete_partner_payout(bank_batch,2,bank_reference,'{"type":"bank_manual","funds_sent":true}'::jsonb,'server:qa-fixture');
 if result is distinct from replay or result->>'status' is distinct from 'paid' then raise exception 'QA bank replay failed'; end if;
 perform public.commerce_partner_save_payout_preference(crypto_partner,'usdc_polygon',
  '0x1111111111111111111111111111111111111111','partner-2026-12-v2',true);
 result:=public.commerce_prepare_partner_payout(crypto_batch,crypto_partner,'usdc_polygon','0x2222222222222222222222222222222222222222');
 if result->>'token_address' is distinct from '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359' or result->>'chain_id' is distinct from '137' then
  raise exception 'QA crypto token snapshot failed';
 end if;
 result:=public.commerce_start_partner_payout(crypto_batch,1);
 start_time:=date_trunc('second',(result->>'processing_at')::timestamptz);
 tx:='0x'||md5(crypto_batch::text)||md5(crypto_invoice::text);
 crypto_reference:='polygon:'||tx||':7';
 proof:=jsonb_build_object('type','usdc_polygon_transfer','chain_id',137,
  'token_address','0x3c499c542cef5e3811e1192ce70d8cc03d5c3359','tx_hash',tx,'log_index',7,
  'from_address','0x2222222222222222222222222222222222222222','to_address','0x1111111111111111111111111111111111111111',
  'amount_units','5000000000','block_number',100,'block_hash','0x'||repeat('b',64),
  'block_timestamp',start_time,'finalized_block_number',101,'verified_at',clock_timestamp());
 begin
  perform public.commerce_complete_partner_payout(crypto_batch,2,crypto_reference,proof-'to_address','server:qa-fixture');
  raise exception 'QA incomplete proof was accepted' using errcode='22000';
 exception when sqlstate '22023' then null;
 end;
 result:=public.commerce_complete_partner_payout(crypto_batch,2,crypto_reference,proof,'server:qa-fixture');
 replay:=public.commerce_complete_partner_payout(crypto_batch,2,crypto_reference,proof,'server:qa-fixture');
 if result is distinct from replay or result->>'status' is distinct from 'paid' then raise exception 'QA crypto completion/replay failed'; end if;
 execute 'reset role';
 if (select count(*) from public.commerce_partner_payouts where id in(bank_batch,crypto_batch))<>2 then
  raise exception 'QA ledger has missing or duplicate payment records';
 end if;
 if exists(select 1 from public.commerce_partner_commissions where invoice_id in(bank_invoice,crypto_invoice) and status<>'paid') then
  raise exception 'QA frozen commissions were not settled';
 end if;
 foreach relation_name in array array['commerce_partner_payout_preferences','commerce_partner_payout_batches','commerce_partner_payout_items'] loop
  if not (select relrowsecurity from pg_class where oid=('public.'||relation_name)::regclass)
   or has_table_privilege('anon','public.'||relation_name,'SELECT,INSERT,UPDATE,DELETE')
   or has_table_privilege('authenticated','public.'||relation_name,'SELECT,INSERT,UPDATE,DELETE') then
   raise exception 'QA payout table permission leak: %',relation_name;
  end if;
 end loop;
 foreach function_name in array array[
  'public.commerce_partner_save_payout_preference(uuid,text,text,text,boolean)',
  'public.commerce_partner_payout_overview(uuid)','public.commerce_prepare_partner_payout(uuid,uuid,text,text)',
  'public.commerce_start_partner_payout(uuid,integer)','public.commerce_cancel_partner_payout(uuid,integer,boolean)',
  'public.commerce_complete_partner_payout(uuid,integer,text,jsonb,text)','public.commerce_partner_read_payout_bank(uuid)'] loop
  if has_function_privilege('anon',function_name,'EXECUTE') or has_function_privilege('authenticated',function_name,'EXECUTE')
   or not has_function_privilege('service_role',function_name,'EXECUTE')
   or (select prosecdef from pg_proc where oid=function_name::regprocedure) then
   raise exception 'QA payout RPC permission leak: %',function_name;
  end if;
 end loop;
 perform set_config('pure.payout_smoke_result','passed: bank and native-USDC lifecycle, replay, stale versions, missing proof, bigint amount, caller grants, RLS',true);
end;
$$;
select current_setting('pure.payout_smoke_result') as result;
rollback;
