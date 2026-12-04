-- Retain historical entries and issued credits while retiring the campaign API.
drop function if exists public.commerce_spin_campaign(text);
drop function if exists public.commerce_submit_spin(text, uuid, text, integer);
