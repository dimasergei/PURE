import type { NextApiRequest, NextApiResponse } from 'next';
import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { OperatorError, UUID, digest, equalSecret, readVeniceBalance, BALANCE_FLOOR_USD, safeError } from './guard';
import { getJob, publicJobs } from './jobs';
import { createOperatorStore, OperatorStoreError, type AgentRun, type Approval, type JsonObject } from './operator-store';
import { createRun, executeRun, type RunnerDependencies } from './operator-runner';
import { approve, rollback, rollbackToken } from './operator-approve';
import { verifyHook } from './operator-hook';
import { readChatFile, readChatThread } from './operator-context';
type Action='run'|'approve'|'reject'|'rollback'|'queue'|'cron'|'hook';
interface ApiDependencies extends Partial<RunnerDependencies>{authenticate?:(req:NextApiRequest,deps:any)=>Promise<any>;schedule?:(promise:Promise<unknown>)=>void;now?:()=>number}
function scalar(value:unknown):string{return typeof value==='string'?value:'';}
function body(req:NextApiRequest,fields:string[]):any{
  if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))throw new OperatorError('JSON_REQUIRED','Send JSON.',415);
  let value=req.body;
  if(typeof value==='string'){try{value=JSON.parse(value);}catch{throw new OperatorError('INVALID_JSON','Send valid JSON.',400);}}
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!fields.includes(key))||Buffer.byteLength(JSON.stringify(value))>32000)
    throw new OperatorError('INVALID_REQUEST','The request contains unsupported fields or exceeds its size limit.',400);
  return value;
}
function requireId(value:unknown):string{if(typeof value!=='string'||!UUID.test(value))throw new OperatorError('INVALID_ID','Use a valid record ID.',400);return value.toLowerCase();}
function publicRun(run:AgentRun){const context=(run.snapshot_json?.context||{}) as JsonObject;return {...run,thread_id:context.thread_id??null,request_id:context.request_id??null,input_message:context.message??null};}
function publicApproval(row:Approval,actor:any,env:NodeJS.ProcessEnv){return {...row,executable:row.tool.startsWith('inventory_'),execution_block_reason:row.tool==='connection_change'?'A verified idempotency and rollback adapter is required.':null,...(row.status==='approved'&&row.rollback_available?{rollback_token:rollbackToken(row,actor.owner_hash,env)}:{})};}
function stableUuid(value:string){const hash=digest(value);return hash.slice(0,8)+'-'+hash.slice(8,12)+'-4'+hash.slice(13,16)+'-a'+hash.slice(17,20)+'-'+hash.slice(20,32);}
async function rawBody(req:NextApiRequest):Promise<Buffer>{
  if(Buffer.isBuffer(req.body))return req.body;
  if(req.body!==undefined)throw new OperatorError('RAW_BODY_REQUIRED','Webhook signature verification requires the original bytes.',400);
  const chunks:Buffer[]=[];let length=0;
  for await(const chunk of req){const next=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);length+=next.length;if(length>1048576)throw new OperatorError('PAYLOAD_TOO_LARGE','The webhook exceeds its size limit.',413);chunks.push(next);}
  return Buffer.concat(chunks);
}
export async function handleOperator(req:NextApiRequest,res:NextApiResponse,action:Action,deps:ApiDependencies={}):Promise<any>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const env=deps.env||process.env;
  try{
    const db=deps.db||require('./inventory-db').inventoryDb();
    let actor:any;
    if(action==='cron'||action==='hook'){
      if(action==='cron'){
        if(req.method!=='GET')throw new OperatorError('METHOD_NOT_ALLOWED','Use GET.',405);
        if(!env.CRON_SECRET||env.CRON_SECRET.length<32||!equalSecret(scalar(req.headers.authorization),'Bearer '+env.CRON_SECRET))throw new OperatorError('UNAUTHORIZED','The cron bearer secret is invalid.',401);
        if(env.OPERATOR_CRON_ENABLED!=='true')return res.status(503).json({error:{code:'CRON_DISABLED',message:'Operator cron activation requires owner approval.'}});
      }
      actor={method:'worker',role:'ADMIN',actor_role:'ADMIN',owner_hash:require('./admin-auth').ownerHash(env),impersonating:false};
    }else{
      actor=await (deps.authenticate||require('./admin-auth').assertAdmin)(req,{db,env,workspace:'studio'});
      if(actor.method!=='session'||actor.role!=='ADMIN'||actor.actor_role!=='ADMIN'||actor.impersonating||!/^[a-f0-9]{64}$/.test(actor.owner_hash||''))
        throw new OperatorError('ADMIN_REQUIRED','Sign in to the ADMIN workspace.',403);
    }
    const store=deps.store||createOperatorStore({db,ownerHash:actor.owner_hash});
    const work={...deps,db,store,actor,env} as RunnerDependencies;
    if(action==='hook'){
      if(req.method!=='POST')throw new OperatorError('METHOD_NOT_ALLOWED','Use POST.',405);
      const event=verifyHook(await rawBody(req),req.headers,env,(deps.now||Date.now)());
      return res.status(200).json(await store.recordWebhook(event));
    }
    if((action==='run'||action==='queue')&&req.method==='GET'){
      if(req.query.id)return res.status(200).json({run:publicRun(await store.getRun(requireId(req.query.id)))});
      const [runs,approvals,queue]=await Promise.all([store.listRuns({limit:30,...(req.query.thread_id?{threadId:requireId(req.query.thread_id)}:{})}),store.listApprovals({limit:100}),store.getQueueState()]);
      return res.status(200).json({jobs:publicJobs(),runs:runs.map(publicRun),approvals:approvals.map(row=>publicApproval(row,actor,env)),queue});
    }
    if(action==='queue'&&req.method==='POST'){
      const value=body(req,['action']);if(value.action!=='resume')throw new OperatorError('INVALID_REQUEST','Choose resume.',400);
      await store.getQueueState();const balance=await readVeniceBalance({env,fetchImpl:deps.fetchImpl});
      if(balance.usd<BALANCE_FLOOR_USD)throw new OperatorError('BALANCE_FLOOR','The verified USD balance remains below $2.00.',409,'capped');
      if(!balance.canConsume)throw new OperatorError('INFERENCE_ACCESS_DENIED','Venice denied access for the configured inference key. Check its consumption limits and credits.',409,'capped');
      return res.status(200).json({queue:await store.resumeQueue({decisionId:randomUUID(),reason:'Owner resumed the queue after a verified balance check.'})});
    }
    if(action==='run'&&req.method==='POST'&&req.query.cancel==='1'){
      const value=body(req,['id']),id=requireId(value.id);await store.getRun(id);
      return res.status(200).json({run:publicRun(await store.cancelRun(id))});
    }
    if(action==='cron'||action==='run'&&req.method==='POST'){
      const value=action==='cron'?{job_id:scalar(req.query.job)}:body(req,['job_id','message','thread_id','request_id','attachment_ids']);
      const job=typeof value.job_id==='string'?getJob(value.job_id):undefined;
      if(!job||action==='cron'&&!job.cron)throw new OperatorError('JOB_NOT_FOUND','Choose a registered job.',404);
      const context:JsonObject={};
      if(job.id==='chat'){
        if(typeof value.message!=='string'||!value.message.trim()||value.message.length>12000)throw new OperatorError('MESSAGE_REQUIRED','Enter a message up to 12,000 characters.',400);
        context.message=value.message;context.request_id=requireId(value.request_id);
        const thread=value.thread_id?await readChatThread(requireId(value.thread_id),{db,actor}):null;
        if(thread)context.thread_id=thread.id;
        if(value.attachment_ids!==undefined){
          if(!Array.isArray(value.attachment_ids)||value.attachment_ids.length>20)throw new OperatorError('INVALID_ATTACHMENTS','Attach at most 20 saved documents.',400);
          const ids=[...new Set<string>(value.attachment_ids.map(requireId))];
          for(const id of ids)await readChatFile(id,thread,{db,actor});
          context.attachment_ids=ids;
        }
      }else if(value.message!==undefined||value.thread_id!==undefined||value.request_id!==undefined||value.attachment_ids!==undefined)throw new OperatorError('INVALID_REQUEST','Scheduled jobs accept job_id only.',400);
      const id=action==='cron'?stableUuid('cron:'+job.id+':'+Math.floor((deps.now||Date.now)()/60000)):typeof context.request_id==='string'?context.request_id:randomUUID();
      const run=await createRun(job,context,work,id);
      if(run.status==='queued'){
        const pending=executeRun(run.id,work).catch(error=>{console.error('[PURE operator] worker stopped',safeError(error).code);});
        (deps.schedule||waitUntil)(pending);
      }
      return res.status(run.status==='queued'||run.status==='running'?202:200).json({run:publicRun(run),approvals:[]});
    }
    if(req.method!=='POST')throw new OperatorError('METHOD_NOT_ALLOWED','Use POST.',405);
    if(action==='approve'){const value=body(req,['id']);return res.status(200).json(await approve(requireId(value.id),store,work));}
    if(action==='reject'){const value=body(req,['id','note']),id=requireId(value.id);if(typeof value.note!=='string'||value.note.length>2000)throw new OperatorError('INVALID_NOTE','Enter a rejection note up to 2,000 characters.',400);await store.getApproval(id);return res.status(200).json({approval:await store.rejectApproval({id,note:value.note})});}
    if(action==='rollback'){const value=body(req,['token']);if(typeof value.token!=='string'||value.token.length>200)throw new OperatorError('INVALID_ROLLBACK','Use a valid rollback token.',400);return res.status(200).json(await rollback(value.token,store,work));}
    throw new OperatorError('NOT_FOUND','This operator action is unavailable.',404);
  }catch(error){
    const known=error instanceof OperatorError||error instanceof OperatorStoreError;
    const status=known?error.status:[401,403].includes((error as any)?.status)?(error as any).status:503;
    const value=known?{code:error.code,message:error.message}:status===401||status===403?{code:'UNAUTHORIZED',message:'Sign in to the ADMIN workspace.'}:safeError(error);
    return res.status(status).json({error:value});
  }
}
