import {openDB} from 'idb';
import {emptyState,parseBackup,type State} from './domain';
export const database=openDB('bvp-control-system',1,{upgrade(db){db.createObjectStore('state');}});
export async function readState(){const db=await database;const raw=await db.get('state','main');return raw?parseBackup(JSON.stringify(raw)):emptyState();}
export async function writeState(s:State,expected:number){const db=await database;const tx=db.transaction('state','readwrite');const old=await tx.store.get('main');if(old&&old.revision!==expected){tx.abort();await tx.done.catch(()=>undefined);throw Error('Данные изменены в другой вкладке. Перезагрузите страницу.');}await tx.store.put(s,'main');await tx.done;}

