import { OperatorError, retryRead } from './guard';
import type { AgentRun, JsonObject, OperatorStore } from './operator-store';

/** Reuses owner-scoped RPCs. Uploaded bytes and storage credentials never enter a model call. */
export async function readChatFile(id:string,thread:any,deps:{db:any;actor:any;signal?:AbortSignal}):Promise<any>{
  const file=await retryRead(async()=>{
    const result=await deps.db.rpc('pure_admin_studio_file_get',{p_actor_owner_hash:deps.actor.owner_hash,p_id:id,p_with_text:true});
    if(result.error||!result.data)throw new OperatorError('FILE_UNAVAILABLE','This attachment is unavailable.',404);
    return result.data;
  },deps.signal);
  if(file.status!=='ready'||file.extraction?.status!=='ready'||typeof file.text!=='string')
    throw new OperatorError('FILE_TEXT_UNAVAILABLE','Attach a document with completed text extraction.',409);
  if(/^(?:image|audio|video)\//i.test(file.mime||''))
    throw new OperatorError('FILE_MEDIA_UNSUPPORTED','This release accepts extracted document text. Image and audio analysis is unavailable.',400);
  // Explicit attachment IDs may reuse this owner's saved files across conversations.
  // The file RPC enforces owner scope; unselected project files are never loaded.
  return file;
}
export async function readChatThread(id:string,deps:{db:any;actor:any;signal?:AbortSignal}):Promise<any>{
  return retryRead(async()=>{
    const result=await deps.db.rpc('pure_admin_studio_get_thread',{p_actor_owner_hash:deps.actor.owner_hash,p_thread_id:id});
    if(result.error||!result.data)throw new OperatorError('THREAD_NOT_FOUND','This conversation is unavailable.',404);
    return result.data;
  },deps.signal);
}
export async function chatEvidence(run:AgentRun,store:OperatorStore,deps:{db:any;actor:any;signal?:AbortSignal}):Promise<JsonObject>{
  const context=(run.snapshot_json.context||{}) as JsonObject;
  const thread=typeof context.thread_id==='string'?await readChatThread(context.thread_id,deps):null;
  const prior=thread?await store.listRuns({threadId:thread.id,limit:20}):[];
  const messages:any[]=(Array.isArray(thread?.messages)?thread.messages:[])
    .filter((m:any)=>['user','assistant'].includes(m.role)&&typeof m.content==='string')
    .map((m:any)=>({role:m.role,content:m.content,created_at:m.created_at||thread.created_at,source:'legacy_thread'}));
  for(const row of prior.filter(row=>row.id!==run.id&&row.created_at<=run.created_at)){
    const previous=row.snapshot_json.context as JsonObject|undefined;
    if(typeof previous?.message==='string')messages.push({role:'user',content:previous.message,created_at:row.created_at,source:row.id});
    if(row.output)messages.push({role:'assistant',content:row.output,created_at:row.finished_at||row.created_at,source:row.id,status:row.status});
  }
  messages.sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
  let available=10000;const history:any[]=[];
  for(const entry of messages.slice(-20).reverse()){
    if(available<=0)break;
    const content=entry.content.slice(-Math.min(3000,available));available-=content.length;
    history.unshift({...entry,content,truncated:content.length<entry.content.length});
  }
  let fileBudget=20000;const files:JsonObject[]=[];
  for(const id of Array.isArray(context.attachment_ids)?context.attachment_ids:[]){
    if(typeof id!=='string')throw new OperatorError('INVALID_ATTACHMENT','Use a saved attachment ID.',400);
    const file=await readChatFile(id,thread,deps),text=file.text.slice(0,Math.min(10000,fileBudget));fileBudget-=text.length;
    files.push({id:file.id,name:file.name,mime:file.mime,text,characters:file.text.length,truncated:Boolean(file.extraction.truncated)||text.length<file.text.length});
  }
  return {history,history_truncated:history.length<messages.length||history.some(m=>m.truncated),attachments:files,
    conversation_context:typeof thread?.context==='string'?thread.context.slice(0,8000):null,
    conversation_context_truncated:typeof thread?.context==='string'&&thread.context.length>8000,
    attachment_text_limit:20000,history_character_limit:10000};
}
