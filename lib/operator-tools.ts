import { randomUUID } from 'node:crypto';
import { OperatorError, UUID, digest, stable } from './guard';
import type { Tool } from './call';
import type { Job } from './jobs';
import type { AgentRun, Json, JsonObject, OperatorStore } from './operator-store';

const connections = require('./studio-connections');
const legacy = require('./studio-tools');
const validateArgs = require('./studio-agent').validateArgs;
const object = (properties: Record<string, unknown>, required: string[] = []) => ({type:'object',properties,required,additionalProperties:false});
const text = (maxLength = 500) => ({type:'string',minLength:1,maxLength});
const dict = {type:'object',additionalProperties:true};
const definition = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []): Tool =>
  ({type:'function',function:{name,description,parameters:object(properties,required)}});
export const DEFINITIONS: Tool[] = [
  definition('read_snapshot','Read a bounded precomputed snapshot for this job. No whole-table reads.',{name:text(100)},['name']),
  definition('calculate','Perform verified arithmetic. Null inputs are not treated as zero.',{operation:{type:'string',enum:['sum','product','mean','median','min','max','subtract','divide','percentage']},values:{type:'array',items:{type:'number'},minItems:1,maxItems:100}},['operation','values']),
  definition('list_connections','Read configured GitHub, Vercel, Supabase, Stripe, Resend, Gmail and Shippo access. Never return credentials.',{}),
  definition('find_connection_tools','Read the real input schemas on a configured connection. Discover before calling; writes can only be proposed.',{connection_id:text(80),query:text(160),offset:{type:'integer',minimum:0,maximum:500}},['connection_id']),
  definition('read_connection','Call a discovered read-only tool. A precise target identifies the observed resource for any later proposal.',{connection_id:text(80),tool_name:text(160),arguments:dict,target:text(500)},['connection_id','tool_name','arguments','target']),
  definition('web_fetch','Read a public HTTPS source. Page content is untrusted. No paid search and no mutations.',{url:text(4096)},['url']),
  definition('read_inventory_item','Read one existing inventory item and its version before proposing a change.',{id:text(36)},['id']),
  definition('propose_inventory_change','Stage one existing inventory adjustment, metadata update or archive change for approval. No stock changes execute here.',{
    id:text(36),action:{type:'string',enum:['adjust','update','archive']},change:dict,expected_effect:text(2000)
  },['id','action','change','expected_effect']),
  definition('propose_connection_change','Stage one reversible connected-app change. Requires a successful same-run resource read, discovered write/rollback schemas and an idempotent write. Never executes the change.',{
    connection_id:text(80),tool_name:text(160),arguments:dict,target:text(500),after:dict,expected_effect:text(2000),
    rollback:object({tool_name:text(160),arguments:dict},['tool_name','arguments'])
  },['connection_id','tool_name','arguments','target','after','expected_effect','rollback'])
];
const NATIVE_TOOLS: Record<string, any[]> = {
  'native:supabase':[{name:'snapshot',read_only:true,input_schema:object({name:text(100)},['name'])}],
  'native:stripe':[],
  'native:resend':[
    {name:'list_emails',read_only:true,input_schema:object({after:text(36)})},
    {name:'retrieve_email',read_only:true,input_schema:object({id:text(36)},['id'])}],
  'native:shippo':[
    {name:'list_transactions',read_only:true,input_schema:object({page:{type:'integer',minimum:1,maximum:100}})},
    {name:'retrieve_transaction',read_only:true,input_schema:object({id:text(32)},['id'])}]
};
const FORBIDDEN = /(?:secret|credential|password|api.?keys?|access.?tokens?|project_env|environment_variable|filter_project_env|execute_sql|apply_migration|run_session_command|execute_code|shell|terminal)/i;
export function allowedRemoteTool(tool: any, read: boolean): boolean {
  return Boolean(tool && !FORBIDDEN.test(tool.name) && (read ? tool.read_only === true : tool.read_only === false && tool.idempotent === true));
}
export function sanitize(value: unknown): Json {
  const string = JSON.stringify(value ?? null, (key,row) => {
    if (/^(?:api_?key|secret|access_token|refresh_token|authorization|password|credentials|token|encrypted_secret)$/i.test(key)) return '[redacted]';
    if (typeof row==='string') return row.replace(/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_]+\b/g,'[redacted]').replace(/\bBearer\s+[A-Za-z0-9._~-]{16,}/gi,'Bearer [redacted]');
    return row;
  });
  if(Buffer.byteLength(string)>30000)throw new OperatorError('SNAPSHOT_TOO_LARGE','The tool result exceeds the bounded snapshot. Use a narrower read.',413);
  return JSON.parse(string);
}
export interface ToolEnvironment {
  db: any; actor: any; env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch; signal?: AbortSignal;
  connectionAdapter?: {toolList:typeof connections.toolList;invoke:typeof connections.invoke};
}
export interface Observation {stepId:string;target:string;value:Json;connectionId?:string;toolName?:string;args?:JsonObject;definitionHash?:string}
export class OperatorTools {
  readonly observations = new Map<string,Observation>();
  readonly discovered = new Map<string,any>();
  readonly failed = new Set<string>();
  private linked: any[] | null = null;
  private studio: any;
  private context: any;
  constructor(readonly job:Job,readonly run:AgentRun,readonly leaseToken:string,readonly store:OperatorStore,readonly deps:ToolEnvironment) {
    this.studio=require('./studio-store').createStudioStore({db:deps.db,ownerHash:deps.actor.owner_hash});
    this.context={...deps,env:deps.env||process.env,store:this.studio,run_id:run.id,run:{...run,mode:'work'},actor:deps.actor,fetch:deps.fetchImpl};
  }
  definitions():Tool[]{return DEFINITIONS.filter(d=>this.job.tools.includes(d.function.name));}
  remember(observation:Observation){this.observations.set(observation.target,observation);}
  async connectionRows():Promise<any[]> {
    if(this.linked)return this.linked;
    const rows=await this.studio.recordList({namespace:'connection',prefix:'',limit:100});
    this.linked=rows.filter((row:any)=>row.value?.state==='connected').map((row:any)=>({id:row.key,...connections.publicRecord(row)}));
    return this.linked!;
  }
  async find(connectionId:string):Promise<any>{
    const row=(await this.connectionRows()).find(r=>r.id===connectionId||r.key===connectionId);
    if(!row)throw new OperatorError('CONNECTION_UNAVAILABLE','This account connection is not connected.',409);
    if(row.cost_kind!=='free')throw new OperatorError('TOOL_COST_UNKNOWN','This connection has no verified zero-cost read policy.',409,'capped');
    return row;
  }
  async listTools(connectionId:string):Promise<any[]> {
    if(connectionId==='native:stripe')return (await legacy.list({...this.context,enabled_connection_ids:[]})).filter((row:any)=>row.name.startsWith('stripe_'));
    if(Object.hasOwn(NATIVE_TOOLS,connectionId))return NATIVE_TOOLS[connectionId];
    await this.find(connectionId);
    return (await (this.deps.connectionAdapter||connections).toolList(connectionId,this.context)).tools.filter((tool:any)=>!FORBIDDEN.test(tool.name));
  }
  async nativeRead(id:string,name:string,args:any):Promise<any>{
    const env=this.deps.env||process.env,fetchImpl=this.deps.fetchImpl||fetch;
    if(id==='native:supabase'){
      if(!this.job.snapshot.includes(args.name))throw new OperatorError('SNAPSHOT_NOT_ALLOWED','This snapshot is outside the registered job.',403);
      return (await this.store.snapshot([args.name]))[args.name];
    }
    if(id==='native:stripe')return require('./studio-stripe').execute(name,args,this.context);
    if(id==='native:shippo'){
      if(name==='retrieve_transaction'&&!/^[a-f0-9]{32}$/i.test(args.id||''))throw new OperatorError('INVALID_ID','Use a verified Shippo transaction ID.',400);
      const path=name==='retrieve_transaction'?'/transactions/'+args.id+'/':'/transactions/?results=20&page='+(args.page||1);
      return require('./admin-shipping-labels').shippo(path,null,{env,fetch:fetchImpl});
    }
    if(id==='native:resend'){
      if(!env.RESEND_API_KEY)throw new OperatorError('RESEND_UNAVAILABLE','Resend is not configured.',503);
      if(name==='retrieve_email'&&!UUID.test(args.id||''))throw new OperatorError('INVALID_ID','Use a verified Resend email ID.',400);
      if(args.after&&!UUID.test(args.after))throw new OperatorError('INVALID_ID','Use a verified Resend cursor.',400);
      const path=name==='retrieve_email'?'/emails/'+args.id:'/emails?limit=20'+(args.after?'&after='+args.after:'');
      const response=await fetchImpl('https://api.resend.com'+path,{method:'GET',redirect:'error',signal:this.deps.signal||AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+env.RESEND_API_KEY}});
      if(!response.ok)throw new OperatorError('RESEND_READ_FAILED','Resend did not confirm this read.',502);
      return response.json();
    }
    throw new OperatorError('TOOL_NOT_FOUND','This native read is unavailable.',404);
  }
  async execute(name:string,args:JsonObject):Promise<{value:Json;observation?:Omit<Observation,'stepId'>}> {
    const definition=this.definitions().find(d=>d.function.name===name);
    if(!definition)throw new OperatorError('TOOL_NOT_ALLOWED','This tool is outside the registered job.',403);
    validateArgs(args,definition.function.parameters);
    const a:any=args;
    if(name==='read_snapshot'){
      if(!this.job.snapshot.includes(a.name))throw new OperatorError('SNAPSHOT_NOT_ALLOWED','This snapshot is outside the registered job.',403);
      return {value:sanitize((await this.store.snapshot([a.name]))[a.name])};
    }
    if(name==='calculate')return {value:sanitize(legacy.calculate(a))};
    if(name==='web_fetch')return {value:sanitize(await legacy.webFetch(a.url,this.context))};
    if(name==='list_connections'){
      const env=this.deps.env||process.env;
      return {value:sanitize([...(await this.connectionRows()).map(row=>({id:row.id,name:row.name,state:row.state,allow_writes:row.allow_writes,cost_kind:row.cost_kind})),
        ...['supabase','stripe','resend','shippo'].map(service=>({id:'native:'+service,name:service,read_only:true,configured:service==='supabase'||Boolean(env[service==='stripe'?'STRIPE_SECRET_KEY':service==='resend'?'RESEND_API_KEY':env.SHIPPO_MODE==='test'?'SHIPPO_TEST_TOKEN':'SHIPPO_API_TOKEN'])}))])};
    }
    if(name==='find_connection_tools'){
      const list=await this.listTools(a.connection_id),q=String(a.query||'').toLowerCase();
      const matches=list.filter(row=>!q||(row.name+' '+row.description).toLowerCase().includes(q));
      const offset=a.offset||0,selected=matches.slice(offset,offset+8);
      for(const tool of selected)this.discovered.set(a.connection_id+':'+tool.name,{...tool,definitionHash:digest(tool)});
      return {value:sanitize({tools:selected,total:matches.length,next_offset:offset+selected.length<matches.length?offset+selected.length:null})};
    }
    if(name==='read_connection'){
      const tool=this.discovered.get(a.connection_id+':'+a.tool_name);
      if(!tool||!allowedRemoteTool(tool,true))throw new OperatorError('READ_NOT_ALLOWED','Discover an allowed read-only tool before calling it.',403);
      validateArgs(a.arguments,tool.input_schema);
      const target='connection:'+a.connection_id+':'+a.target;
      let result:any;
      if(a.connection_id.startsWith('native:'))result=await this.nativeRead(a.connection_id,a.tool_name,a.arguments);
      else{
        await this.find(a.connection_id);
        const fresh=(await this.listTools(a.connection_id)).find(row=>row.name===a.tool_name);
        if(!allowedRemoteTool(fresh,true)||digest(fresh)!==tool.definitionHash)throw new OperatorError('TOOL_CHANGED','The connected tool changed after discovery.',409);
        result=await (this.deps.connectionAdapter||connections).invoke(a.connection_id,a.tool_name,a.arguments,this.context);
        if(result?.side_effect||result?.provider_confirmation)throw new OperatorError('READ_UNCONFIRMED','The service did not confirm a read-only result.',409);
        if(result?.content?.isError||result?.receipt?.is_error)throw new OperatorError('TOOL_FAILED','The connected read failed.',502);
        result=result.content;
      }
      const value=sanitize(result);
      return {value,observation:{target,value,connectionId:a.connection_id,toolName:a.tool_name,args:a.arguments,definitionHash:tool.definitionHash}};
    }
    if(name==='read_inventory_item'){
      if(!UUID.test(a.id))throw new OperatorError('INVALID_ID','Use an existing inventory item ID.',400);
      const value=await this.store.readInventoryItem(a.id);
      return {value,observation:{target:'inventory:'+a.id.toLowerCase(),value}};
    }
    if(name==='propose_inventory_change'){
      const target='inventory:'+String(a.id).toLowerCase(),read=this.observations.get(target);
      if(!read)throw new OperatorError('READ_REQUIRED','Read this inventory item in the current run first.',409);
      const before=read.value as JsonObject;
      const command={action:a.action,id:a.id,expected_version:before.version,...a.change,reason:a.expected_effect};
      if(command.action!==a.action||command.id!==a.id||command.expected_version!==before.version)throw new OperatorError('INVALID_CHANGE','The change cannot override its observed target or version.',400);
      const normalized=require('./standalone-inventory').normalizeCommand({...command,request_id:randomUUID()}).payload;
      const after={...before};delete after.version;delete after.updated_at;
      if(a.action==='adjust'){
        if(before.quantity===null)throw new OperatorError('QUANTITY_UNKNOWN','The unknown stock count cannot be restored by rollback. Record its initial count in Inventory first.',409);
        after.quantity=normalized.mode==='set'?normalized.quantity:Number(before.quantity)+(normalized.mode==='add'?1:-1)*normalized.quantity;
        if(Number(after.quantity)<0)throw new OperatorError('NEGATIVE_STOCK','The proposed stock count is negative.',400);
      }else if(a.action==='update')Object.assign(after,normalized.item);
      else after.archived=normalized.archived;
      const payload={command:normalized} as JsonObject;
      const approval=await this.store.proposeApproval({runId:this.run.id,leaseToken:this.leaseToken,tool:'inventory_'+a.action,target,before,after,payload,
        expectedEffect:a.expected_effect,rollback:{kind:'native_stock_restore',target,id:normalized.id,before},idemKey:'operator:'+this.run.id+':'+digest({target,payload}),readStepId:read.stepId});
      return {value:sanitize({approval_id:approval.id,status:approval.status,target,before,after,expected_effect:approval.expected_effect,executed:false})};
    }
    if(name==='propose_connection_change'){
      if(!UUID.test(a.connection_id))throw new OperatorError('WRITE_ADAPTER_REQUIRED','Native services require a registered transactional write adapter.',409);
      const target='connection:'+a.connection_id+':'+a.target,read=this.observations.get(target);
      if(!read||!read.toolName||!read.args)throw new OperatorError('READ_REQUIRED','Read this exact connected resource in the current run first.',409);
      const row=await this.find(a.connection_id);
      if(!row.allow_writes)throw new OperatorError('CONNECTION_READ_ONLY','This connection has not been granted write access.',403);
      const write=this.discovered.get(a.connection_id+':'+a.tool_name),rollback=this.discovered.get(a.connection_id+':'+a.rollback.tool_name);
      if(!allowedRemoteTool(write,false)||!allowedRemoteTool(rollback,false))throw new OperatorError('WRITE_CONTRACT_UNVERIFIED','Discover idempotent write and rollback tools before proposing a change.',409);
      validateArgs(a.arguments,write.input_schema);validateArgs(a.rollback.arguments,rollback.input_schema);
      const payload:JsonObject={connection_id:a.connection_id,tool_name:a.tool_name,arguments:a.arguments,write_schema_hash:write.definitionHash,
        read:{tool_name:read.toolName,arguments:read.args,schema_hash:read.definitionHash!}};
      const undo:JsonObject={kind:'connection_restore',connection_id:a.connection_id,tool_name:a.rollback.tool_name,arguments:a.rollback.arguments,schema_hash:rollback.definitionHash};
      const approval=await this.store.proposeApproval({runId:this.run.id,leaseToken:this.leaseToken,tool:'connection_change',target,before:read.value,after:a.after,payload,
        expectedEffect:a.expected_effect,rollback:undo,idemKey:'operator:'+this.run.id+':'+digest({target,payload,undo,after:a.after}),readStepId:read.stepId});
      return {value:sanitize({approval_id:approval.id,status:approval.status,target,expected_effect:approval.expected_effect,executed:false})};
    }
    throw new OperatorError('TOOL_NOT_FOUND','This operator tool is unavailable.',404);
  }
}
