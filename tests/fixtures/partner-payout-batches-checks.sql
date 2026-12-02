-- Disposable/QA only after the migration. Fabricated rows; always rolled back.
begin;
create temporary table payout_test_results(label text not null);
create function pg_temp.payout_assert(ok boolean,label text) returns void language plpgsql as $$
begin
 if ok is distinct from true then raise exception 'Payout assertion failed: %',label; end if;
 insert into payout_test_results values(label);
end;
$$;
create function pg_temp.payout_service(statement text) returns jsonb language plpgsql as $$
declare result jsonb;
begin
 execute 'set local role service_role';
 execute statement into result;
 execute 'reset role';
 return result;
exception when others then execute 'reset role'; raise;
end;
$$;
create function pg_temp.payout_reject(statement text,wanted_state text,label text) returns void language plpgsql as $$
declare actual_state text;
begin
 begin
  perform pg_temp.payout_service(statement);
 exception when others then
  get stacked diagnostics actual_state=returned_sqlstate;
  if actual_state=wanted_state then perform pg_temp.payout_assert(true,label); return; end if;
  raise exception 'Wrong SQLSTATE for %: expected %, received %',label,wanted_state,actual_state;
 end;
 raise exception 'Expected rejection did not occur: %',label;
end;
$$;
create function pg_temp.payout_seed(partner uuid,amount integer,state text default 'eligible',reference_value text default null)
returns uuid language plpgsql as $$
declare invoice uuid:=gen_random_uuid(); commission uuid:=gen_random_uuid();
begin
 insert into public.commerce_invoices(id,customer_id,customer_email,customer_name,kind,request_digest,request_data,status,currency)
 values(invoice,gen_random_uuid(),'payout-fixture@example.invalid','Payout QA fixture','goods',repeat('a',64),'{}'::jsonb,'delivered','USD');
 insert into public.commerce_partner_commissions(id,invoice_id,partner_id,basis_cents,rate_bps,amount_cents,status,eligible_at,payout_reference)
 values(commission,invoice,partner,amount*10,1000,amount,state,now()-interval '1 second',reference_value);
 return commission;
end;
$$;

do $$
declare
 partner uuid:=gen_random_uuid(); cached_partner uuid:=gen_random_uuid(); batch uuid:=gen_random_uuid();
 earning_one uuid; earning_two uuid; offset_one uuid; new_earning uuid; new_offset uuid;
 result jsonb; repeated jsonb; overview jsonb; bank_snapshot jsonb;
 reference_value text:='fixture-bank-'||gen_random_uuid()::text;
begin
 perform pg_temp.payout_service(format('select public.commerce_join_partner(%L::uuid,%L,%L)',partner,'QA-'||upper(substr(partner::text,1,8)),'partner-2026-12-v2'));
 perform pg_temp.payout_service(format('select public.commerce_join_partner(%L::uuid,%L,%L)',partner,'QA-REPLAY','partner-2026-12-v2'));
 perform pg_temp.payout_assert((select terms_version='partner-2026-12-v2' and code<>'QA-REPLAY' from public.commerce_partners where customer_id=partner),'v2 enrollment and replay preserve partner');
 perform pg_temp.payout_service(format('select public.commerce_join_partner(%L::uuid,%L,%L)',cached_partner,'QA-'||upper(substr(cached_partner::text,1,8)),'partner-2026-11-v1'));
 perform pg_temp.payout_assert((select terms_version='partner-2026-11-v1' from public.commerce_partners where customer_id=cached_partner),'cached v1 enrollment remains compatible');
 perform pg_temp.payout_reject(format('select public.commerce_join_partner(%L::uuid,%L,null)',gen_random_uuid(),'QA-NULL'),'22023','NULL enrollment terms rejected');
 perform pg_temp.payout_reject(format('select public.commerce_partner_save_payout_preference(%L::uuid,%L,%L,%L,true)',partner,'usdc_polygon','0x1111111111111111111111111111111111111111','partner-2026-11-v1'),'22023','crypto requires current terms');
 perform pg_temp.payout_reject(format('select public.commerce_partner_save_payout_preference(%L::uuid,%L,%L,%L,null)',partner,'usdc_polygon','0x1111111111111111111111111111111111111111','partner-2026-12-v2'),'22023','NULL payout authorization rejected');
 perform pg_temp.payout_reject(format('select public.commerce_partner_save_payout_preference(%L::uuid,%L,%L,%L,true)',partner,'usdc_polygon','0x0000000000000000000000000000000000000000','partner-2026-12-v2'),'22023','zero wallet rejected');
 perform pg_temp.payout_reject(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,%L)',batch,partner,'usdc_polygon','0x2222222222222222222222222222222222222222'),'22023','crypto requires recipient consent');
 insert into public.commerce_partner_banks(partner_id,encrypted_details,bank_name,account_type,country,last4)
 values(partner,'fixture-envelope-'||repeat('x',80),'Fixture bank','checking','US','1234');
 earning_one:=pg_temp.payout_seed(partner,20000);
 earning_two:=pg_temp.payout_seed(partner,10000);
 offset_one:=pg_temp.payout_seed(partner,5000,'reversed','fixture-earlier-paid');
 result:=pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,null)',batch,partner,'bank'));
 perform pg_temp.payout_assert(result->>'status'='prepared' and (result->>'amount_cents')::integer=25000 and (result->>'item_count')::integer=3,'bank preparation freezes earnings and offsets');
 perform pg_temp.payout_assert(not(result ? 'encrypted_details') and not(result ? 'proof'),'public batch hides private envelope and proof');
 repeated:=pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,null)',batch,partner,'bank'));
 perform pg_temp.payout_assert(result=repeated,'prepare request ID is idempotent');
 perform pg_temp.payout_reject(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,null)',gen_random_uuid(),partner,'bank'),'PT409','one active payout per partner');
 perform pg_temp.payout_reject(format('select public.commerce_record_partner_payout(%L::uuid,%L::uuid,25000,%L,%L)',gen_random_uuid(),partner,'legacy-while-reserved','server:fixture-admin'),'PT409','legacy payout cannot consume reservations');
 bank_snapshot:=pg_temp.payout_service(format('select public.commerce_partner_read_payout_bank(%L::uuid)',batch));
 perform pg_temp.payout_assert(bank_snapshot->>'partner_id'=partner::text and bank_snapshot->>'encrypted_details'='fixture-envelope-'||repeat('x',80),'bank snapshot preserves partner AAD envelope');
 perform pg_temp.payout_assert(exists(select 1 from public.commerce_partner_settings_audit where partner_id=partner and action='admin_bank_details_read'),'bank snapshot access audited');
 new_earning:=pg_temp.payout_seed(partner,7000);
 perform pg_temp.payout_reject(format('select public.commerce_start_partner_payout(%L::uuid,99)',batch),'PT409','stale start version rejected');
 result:=pg_temp.payout_service(format('select public.commerce_start_partner_payout(%L::uuid,1)',batch));
 perform pg_temp.payout_assert(result->>'status'='processing' and (result->>'amount_cents')::integer=25000,'new earnings do not enlarge frozen payout');
 update public.commerce_partner_commissions set status='reversed' where id=earning_one;
 new_offset:=pg_temp.payout_seed(partner,1000,'reversed','fixture-later-reversal');
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,'{"type":"bank_manual"}','server:fixture-admin'),'22023','missing bank funds-sent confirmation rejected');
 result:=pg_temp.payout_service(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,'{"type":"bank_manual","funds_sent":true}','server:fixture-admin'));
 perform pg_temp.payout_assert(result->>'status'='paid' and (select amount_cents=25000 from public.commerce_partner_payouts where id=batch),'completion records frozen amount after later reversal');
 perform pg_temp.payout_assert((select status='reversed' and payout_reference=reference_value and offset_payout_reference is null from public.commerce_partner_commissions where id=earning_one),'post-start reversed earning becomes future debt');
 perform pg_temp.payout_assert((select status='eligible' and payout_reference is null from public.commerce_partner_commissions where id=new_earning),'new earning remains unpaid');
 perform pg_temp.payout_assert((select offset_payout_reference=reference_value from public.commerce_partner_commissions where id=offset_one) and (select offset_payout_reference is null from public.commerce_partner_commissions where id=new_offset),'only frozen reversal offsets settled');
 repeated:=pg_temp.payout_service(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,'{"type":"bank_manual","funds_sent":true}','server:fixture-admin'));
 perform pg_temp.payout_assert(result=repeated and (select count(*)=1 from public.commerce_partner_payouts where id=batch),'completion replay creates no duplicate payment');
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,'different-bank-reference','{"type":"bank_manual","funds_sent":true}','server:fixture-admin'),'23505','conflicting completed reference rejected');
 perform pg_temp.payout_reject(format('select public.commerce_cancel_partner_payout(%L::uuid,3,true)',batch),'PT409','paid payout cannot be canceled');
 overview:=pg_temp.payout_service(format('select public.commerce_partner_payout_overview(%L::uuid)',partner));
 perform pg_temp.payout_assert(jsonb_array_length(overview->'batches')=1 and not(overview->'batches'->0 ? 'encrypted_details'),'overview returns sanitized history');
end;
$$;

do $$
declare partner uuid:=gen_random_uuid(); batch uuid:=gen_random_uuid(); replacement uuid:=gen_random_uuid(); result jsonb;
begin
 perform pg_temp.payout_service(format('select public.commerce_join_partner(%L::uuid,%L,%L)',partner,'QA-'||upper(substr(partner::text,1,8)),'partner-2026-12-v2'));
 insert into public.commerce_partner_banks(partner_id,encrypted_details,bank_name,account_type,country,last4)
 values(partner,'fixture-envelope-'||repeat('b',80),'Fixture bank','checking','US','9876');
 perform pg_temp.payout_seed(partner,30000);
 perform pg_temp.payout_seed(partner,5000,'reversed','earlier-payout-offset');
 perform pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,null)',batch,partner,'bank'));
 perform pg_temp.payout_seed(partner,2000,'reversed','new-unpaid-reversal');
 perform pg_temp.payout_reject(format('select public.commerce_start_partner_payout(%L::uuid,1)',batch),'PT409','new reversal before start blocks overpayment');
 perform pg_temp.payout_reject(format('select public.commerce_cancel_partner_payout(%L::uuid,1,false)',batch),'22023','cancel requires no-funds-sent confirmation');
 perform pg_temp.payout_service(format('select public.commerce_cancel_partner_payout(%L::uuid,1,true)',batch));
 perform pg_temp.payout_assert(not exists(select 1 from public.commerce_partner_payout_items where batch_id=batch and released_at is null),'cancel releases frozen commission reservations');
 result:=pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,null)',replacement,partner,'bank'));
 perform pg_temp.payout_assert((result->>'amount_cents')::integer=23000 and (result->>'item_count')::integer=3,'replacement batch includes newly owed offset');
 perform pg_temp.payout_service(format('select public.commerce_start_partner_payout(%L::uuid,1)',replacement));
 update public.commerce_partners set status='suspended' where customer_id=partner;
 result:=pg_temp.payout_service(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',replacement,'suspended-external-transfer-'||replacement,'{"type":"bank_manual","funds_sent":true}','server:fixture-admin'));
 perform pg_temp.payout_assert(result->>'status'='paid','later suspension does not block recording funds already sent');
end;
$$;

do $$
declare
 partner uuid:=gen_random_uuid(); batch uuid:=gen_random_uuid(); duplicate_batch uuid:=gen_random_uuid();
 result jsonb; proof jsonb; invalid_proof jsonb; key text; reference_value text;
 sender text:='0x2222222222222222222222222222222222222222';
 recipient text:='0x1111111111111111111111111111111111111111';
 tx text:='0x'||repeat('a',64); start_time timestamptz;
begin
 perform pg_temp.payout_service(format('select public.commerce_join_partner(%L::uuid,%L,%L)',partner,'QA-'||upper(substr(partner::text,1,8)),'partner-2026-12-v2'));
 perform pg_temp.payout_service(format('select public.commerce_partner_save_payout_preference(%L::uuid,%L,%L,%L,true)',partner,'usdc_polygon',recipient,'partner-2026-12-v2'));
 perform pg_temp.payout_seed(partner,500000);
 result:=pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,%L)',batch,partner,'usdc_polygon',sender));
 perform pg_temp.payout_assert((result->>'amount_cents')::integer=500000 and result->>'chain_id'='137' and result->>'token_address'='0x3c499c542cef5e3811e1192ce70d8cc03d5c3359','crypto snapshot exposes exact native USDC token and chain');
 result:=pg_temp.payout_service(format('select public.commerce_start_partner_payout(%L::uuid,1)',batch));
 start_time:=date_trunc('second',(result->>'processing_at')::timestamptz);
 reference_value:='polygon:'||tx||':7';
 proof:=jsonb_build_object('type','usdc_polygon_transfer','chain_id',137,
  'token_address','0x3c499c542cef5e3811e1192ce70d8cc03d5c3359','tx_hash',tx,'log_index',7,
  'from_address',sender,'to_address',recipient,'amount_units','5000000000','block_number',100,
  'block_hash','0x'||repeat('b',64),'block_timestamp',start_time,'finalized_block_number',101,'verified_at',clock_timestamp());
 foreach key in array array['type','chain_id','token_address','tx_hash','log_index','from_address','to_address','amount_units','block_number','block_hash','block_timestamp','finalized_block_number','verified_at'] loop
  invalid_proof:=proof-key;
  perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,invalid_proof,'server:fixture-admin'),'22023','missing crypto proof field rejected: '||key);
 end loop;
 invalid_proof:=proof||jsonb_build_object('amount_units','5000000001');
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,invalid_proof,'server:fixture-admin'),'22023','wrong USDC amount rejected');
 invalid_proof:=proof||jsonb_build_object('to_address',sender);
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,invalid_proof,'server:fixture-admin'),'22023','wrong receiving wallet rejected');
 invalid_proof:=proof||jsonb_build_object('from_address',recipient);
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,invalid_proof,'server:fixture-admin'),'22023','wrong sending wallet rejected');
 invalid_proof:=proof||jsonb_build_object('block_timestamp',start_time-interval '1 second');
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,invalid_proof,'server:fixture-admin'),'22023','prior-second transaction rejected');
 invalid_proof:=proof||jsonb_build_object('finalized_block_number',99);
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,invalid_proof,'server:fixture-admin'),'22023','unfinalized transaction rejected');
 result:=pg_temp.payout_service(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,proof,'server:fixture-admin'));
 perform pg_temp.payout_assert(result->>'status'='paid','same-second finalized USDC payment accepted above bigint conversion boundary');
 perform pg_temp.payout_service(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',batch,reference_value,proof||jsonb_build_object('verified_at',clock_timestamp()),'server:fixture-admin'));
 perform pg_temp.payout_assert((select count(*)=1 from public.commerce_partner_payouts where id=batch),'crypto replay tolerates refreshed verification time without duplicate ledger row');
 perform pg_temp.payout_seed(partner,500000);
 perform pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,%L)',duplicate_batch,partner,'usdc_polygon',sender));
 perform pg_temp.payout_service(format('select public.commerce_start_partner_payout(%L::uuid,1)',duplicate_batch));
 -- Isolate event reuse from the time-window check for this deliberate fixture.
 update public.commerce_partner_payout_batches set processing_at=start_time where id=duplicate_batch;
 perform pg_temp.payout_reject(format('select public.commerce_complete_partner_payout(%L::uuid,2,%L,%L::jsonb,%L)',duplicate_batch,reference_value,proof,'server:fixture-admin'),'23505','crypto event cannot settle a second payout');
 perform pg_temp.payout_assert(not exists(select 1 from public.commerce_partner_payouts where id=duplicate_batch) and (select status='processing' from public.commerce_partner_payout_batches where id=duplicate_batch),'duplicate-proof failure is atomic');
 perform pg_temp.payout_service(format('select public.commerce_cancel_partner_payout(%L::uuid,2,true)',duplicate_batch));
 perform pg_temp.payout_assert(not exists(select 1 from public.commerce_partner_payout_items where batch_id=duplicate_batch and released_at is null),'processing cancellation releases reservations when no funds sent');
end;
$$;

do $$
declare partner uuid:=gen_random_uuid(); batch uuid:=gen_random_uuid(); table_name text; rpc text; role_name text;
begin
 perform pg_temp.payout_service(format('select public.commerce_join_partner(%L::uuid,%L,%L)',partner,'QA-'||upper(substr(partner::text,1,8)),'partner-2026-12-v2'));
 perform pg_temp.payout_service(format('select public.commerce_partner_save_payout_preference(%L::uuid,%L,%L,%L,true)',partner,'usdc_polygon','0x3333333333333333333333333333333333333333','partner-2026-12-v2'));
 perform pg_temp.payout_seed(partner,9999);
 perform pg_temp.payout_reject(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,%L)',batch,partner,'usdc_polygon','0x2222222222222222222222222222222222222222'),'22023','US$100 minimum preserved');
 perform pg_temp.payout_seed(partner,1);
 perform pg_temp.payout_service(format('select public.commerce_prepare_partner_payout(%L::uuid,%L::uuid,%L,%L)',batch,partner,'usdc_polygon','0x2222222222222222222222222222222222222222'));
 perform pg_temp.payout_service(format('select public.commerce_partner_save_payout_preference(%L::uuid,%L,%L,%L,true)',partner,'usdc_polygon','0x4444444444444444444444444444444444444444','partner-2026-12-v2'));
 perform pg_temp.payout_reject(format('select public.commerce_start_partner_payout(%L::uuid,1)',batch),'PT409','destination change before start requires new review');
 foreach table_name in array array['commerce_partner_payout_preferences','commerce_partner_payout_batches','commerce_partner_payout_items'] loop
  perform pg_temp.payout_assert((select relrowsecurity from pg_class where oid=('public.'||table_name)::regclass),'RLS enabled: '||table_name);
  foreach role_name in array array['anon','authenticated'] loop
   perform pg_temp.payout_assert(not has_table_privilege(role_name,'public.'||table_name,'SELECT,INSERT,UPDATE,DELETE'),role_name||' has no table privileges: '||table_name);
  end loop;
 end loop;
 foreach rpc in array array[
  'public.commerce_partner_save_payout_preference(uuid,text,text,text,boolean)',
  'public.commerce_partner_payout_overview(uuid)',
  'public.commerce_prepare_partner_payout(uuid,uuid,text,text)',
  'public.commerce_start_partner_payout(uuid,integer)',
  'public.commerce_cancel_partner_payout(uuid,integer,boolean)',
  'public.commerce_complete_partner_payout(uuid,integer,text,jsonb,text)',
  'public.commerce_partner_read_payout_bank(uuid)'] loop
  perform pg_temp.payout_assert(not has_function_privilege('anon',rpc,'EXECUTE') and not has_function_privilege('authenticated',rpc,'EXECUTE'),'browser RPC execution denied: '||rpc);
  perform pg_temp.payout_assert(has_function_privilege('service_role',rpc,'EXECUTE') and not(select prosecdef from pg_proc where oid=rpc::regprocedure),'server-only SECURITY INVOKER: '||rpc);
 end loop;
end;
$$;

select count(*) as passed_checks,jsonb_agg(label order by label) as assertions from payout_test_results;
rollback;
