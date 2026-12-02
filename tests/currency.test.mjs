import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const sandbox = {
  nimbleLootClampInteger: (v,min,fallback) => Number.isFinite(Number(v)) ? Math.max(min, Math.floor(Number(v))) : fallback,
  nimbleLootFormatCurrency: c => JSON.stringify(c),
  game:{user:{isGM:true}}, canvas:{scene:{id:'scene'}},
  foundry:{utils:{deepClone:structuredClone,setProperty:(o,p,v)=>{const parts=p.split('.');const last=parts.pop();for(const key of parts)o=o[key]??={};o[last]=v;}}},
  nimbleLootGetData:t=>t.data, nimbleLootCanShowContents:()=>true,
  nimbleLootUpdateState:async(t,v)=>{Object.assign(t.data.state,structuredClone(v));return t.data;},
  nimbleLootTokenDocument:t=>t, nimbleLootSetting:()=>false,
  nimbleLootIsDepleted:()=>false,
  nimbleLootGetLootActor:t=>t.actor,
  nimbleLootGetVisibleLootItems:t=>t.actor.items,
  nimbleLootGetItemQuantity:i=>i.system.quantity,
  nimbleLootIsLootItem:()=>true
};
vm.createContext(sandbox);
vm.runInContext(read('src/loot/constants.js')+'\n'+read('src/loot/services/currencyService.js')+'\n'+read('src/loot/services/transferService.js')+`\nObject.assign(globalThis,{getCurrency:nimbleLootGetCurrency, hasCurrency:nimbleLootActorHasCurrency, add:nimbleLootAddCurrency, subtract:nimbleLootSubtractCurrency, set:nimbleLootSetCurrency, take:nimbleLootTakeCurrency, leave:nimbleLootLeaveCurrency, split:nimbleLootSplitCurrencyEvenlyBetweenParty, takeAll:nimbleLootTakeAllVisibleLoot,takeItem:nimbleLootTakeItem});\nnimbleLootGetScenePartyActors=()=>globalThis.party;`,sandbox);
const plain=o=>JSON.parse(JSON.stringify(o));
function actor(c={gp:188,sp:9,cp:3},{discard=false}={}){
  const a={name:'Hero',writes:[],items:[],update:async payload=>{a.writes.push(plain(payload));if(!discard)for(const [k,v] of Object.entries(payload)){const key=k.split('.').at(-1);c[key]=v;}}};
  // Mimic non-own Foundry DataModel getters.
  const system=Object.create({get currency(){return c;}});
  Object.defineProperty(a,'system',{get:()=>system});
  return a;
}
function token(c={gp:12,sp:8,cp:5}){return {data:{config:{permissions:{playersCanTake:true}},state:{currency:c}},actor:{items:[]}};}
const bal=a=>plain(sandbox.getCurrency(a));
const loot=t=>plain(t.data.state.currency);
const request={gp:2,sp:4,cp:1};
test('Direct fields and inherited getters read all three denominations',()=>{assert.deepEqual(bal(actor()),{gp:188,sp:9,cp:3});assert.equal(sandbox.hasCurrency(actor({gp:0,sp:0,cp:0})),true);});
test('Take currency updates actor and container, preserves each denomination',async()=>{const a=actor(),t=token();await sandbox.take({token:t,actor:a,currency:request});assert.deepEqual(bal(a),{gp:190,sp:13,cp:4});assert.deepEqual(loot(t),{gp:10,sp:4,cp:4});assert.deepEqual(a.writes[0],{'system.currency.gp':190,'system.currency.sp':13,'system.currency.cp':4});});
test('Leave currency debits actor then credits container',async()=>{const a=actor(),t=token();await sandbox.leave({token:t,actor:a,currency:request});assert.deepEqual(bal(a),{gp:186,sp:5,cp:2});assert.deepEqual(loot(t),{gp:14,sp:12,cp:6});});
test('Insufficient funds prevent writes',async()=>{const a=actor(),t=token();await assert.rejects(sandbox.leave({token:t,actor:a,currency:{gp:189}}),/enough/);assert.equal(a.writes.length,0);assert.deepEqual(loot(t),{gp:12,sp:8,cp:5});});
test('Silently discarded credit does not remove coins from loot',async()=>{const a=actor(undefined,{discard:true}),t=token();await assert.rejects(sandbox.take({token:t,actor:a,currency:request}),/did not persist/);assert.deepEqual(loot(t),{gp:12,sp:8,cp:5});});
test('Silently discarded debit does not create coins in loot',async()=>{const a=actor(undefined,{discard:true}),t=token();await assert.rejects(sandbox.leave({token:t,actor:a,currency:request}),/did not persist/);assert.deepEqual(loot(t),{gp:12,sp:8,cp:5});});
test('Reject missing, nested, or invalid actor currency before writing',async()=>{for(const c of [{},{gp:{value:1},sp:0,cp:0},{gp:NaN,sp:0,cp:0}]){const a=actor(c),t=token();await assert.rejects(sandbox.take({token:t,actor:a,currency:request}),/valid numeric/);assert.equal(a.writes.length,0);assert.deepEqual(loot(t),{gp:12,sp:8,cp:5});}});
test('Split retains per-denomination remainders',async()=>{const a=actor({gp:0,sp:0,cp:0}),b=actor({gp:0,sp:0,cp:0});sandbox.party=[a,b];const t=token({gp:5,sp:3,cp:1});await sandbox.split({token:t});assert.deepEqual(bal(a),{gp:2,sp:1,cp:0});assert.deepEqual(bal(b),bal(a));assert.deepEqual(loot(t),{gp:1,sp:1,cp:1});});
test('Split prevalidates all actors before crediting any',async()=>{const a=actor(),b=actor({});sandbox.party=[a,b];const t=token();await assert.rejects(sandbox.split({token:t}),/valid numeric/);assert.equal(a.writes.length,0);assert.deepEqual(loot(t),{gp:12,sp:8,cp:5});});
test('Split debits completed shares even if a later actor rejects update',async()=>{const a=actor(),b=actor(undefined,{discard:true});sandbox.party=[a,b];const t=token();await assert.rejects(sandbox.split({token:t}),/did not persist/);assert.deepEqual(bal(a),{gp:194,sp:13,cp:5});assert.deepEqual(loot(t),{gp:6,sp:4,cp:3});});
test('Take all transfers all coins',async()=>{const a=actor(),t=token();await sandbox.takeAll({token:t,actor:a});assert.deepEqual(bal(a),{gp:200,sp:17,cp:8});assert.deepEqual(loot(t),{gp:0,sp:0,cp:0});});
test('Take all prevalidates currency before moving any items',async()=>{const a=actor({}),t=token();t.actor.items=[{name:'Rope',system:{quantity:1}}];await assert.rejects(sandbox.takeAll({token:t,actor:a}),/valid numeric/);assert.equal(t.actor.items.length,1);});
test('Take item rejects excess quantity before creating items',async()=>{const a=actor(),t=token();t.actor.items=new Map([['rope',{name:'Rope',system:{quantity:2}}]]);await assert.rejects(sandbox.takeItem({token:t,actor:a,itemId:'rope',quantity:3}),/Not enough/);});
