import {migrateV2} from './migration';
import {openDB} from 'idb';
import {emptyState,parseBackup,type State} from './domain';
export const database=openDB('bvp-control-system',1,{upgrade(db){db.createObjectStore('state');}});
export async function readState(){const db=await database;const tx=db.transaction('state','readwrite');const raw=await tx.store.get('main');const initial=raw?parseBackup(JSON.stringify(raw)):emptyState();const next=migrateV2(initial);if(raw&&next!==initial)next.revision=initial.revision+1;if(initial.settings.schemaVersion!=='2')await tx.store.put(initial,'pre-v2');if(next!==initial||!raw)await tx.store.put(next,'main');await tx.done;return next;}
export async function writeState(s:State,expected:number){const db=await database;const tx=db.transaction('state','readwrite');const old=await tx.store.get('main');if(old&&old.revision!==expected){tx.abort();await tx.done.catch(()=>undefined);throw Error('Данные изменены в другой вкладке. Перезагрузите страницу.');}await tx.store.put(s,'main');await tx.done;}


export async function readCheckpoint(){return (await database).get('state','pre-v2');}
