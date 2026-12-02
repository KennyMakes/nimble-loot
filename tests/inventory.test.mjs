import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sandbox={foundry:{utils:{deepClone:structuredClone,setProperty:(o,p,v)=>{const a=p.split('.');const last=a.pop();for(const key of a)o=o[key]??={};o[last]=v;}}}};
vm.createContext(sandbox);
vm.runInContext(read('src/loot/constants.js')+'\n'+read('src/loot/services/inventoryService.js')+`\nObject.assign(globalThis,{quantity:nimbleLootGetItemQuantity,add:nimbleLootAddItemToActor,reduce:nimbleLootReduceSourceItem});`,sandbox);
const plain=o=>JSON.parse(JSON.stringify(o));
function item(quantity=4){const system=Object.create({get quantity(){return quantity;},get objectType(){return 'gear';}});return {name:'Rope',type:'object',get system(){return system;},toObject(){return {_id:'source',folder:'f',sort:1,ownership:{default:0},_stats:{},name:'Rope',type:'object',system:{quantity,objectType:'gear',containerId:'source-bag',description:{public:'Rope'}}};},update:async p=>{quantity=p['system.quantity'];},delete:async()=>{quantity=0;}};}
test('Read and reduce stack quantity through DataModel getter',async()=>{const i=item();assert.equal(sandbox.quantity(i),4);await sandbox.reduce(i,2);assert.equal(sandbox.quantity(i),2);});
test('Add to existing compatible stack',async()=>{const existing=item(2);const actor={items:[existing],createEmbeddedDocuments:()=>{throw new Error('should stack');}};await sandbox.add(actor,item(4),3);assert.equal(sandbox.quantity(existing),5);});
test('New embedded item has no source document metadata or source container reference',async()=>{let payload;const actor={items:[],createEmbeddedDocuments:async(type,items)=>{assert.equal(type,'Item');payload=plain(items[0]);return items;}};await sandbox.add(actor,item(),2);assert.deepEqual(payload,{name:'Rope',type:'object',system:{quantity:2,objectType:'gear',containerId:'',description:{public:'Rope'}}});});
