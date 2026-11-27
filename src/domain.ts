import {z} from 'zod';
export type Row = {id:string; createdAt:string; updatedAt:string; [key:string]:string};
export const collections = ['people','sanctions','reports','investigations','documents','laws','events','promotions','campaigns','payments','work'] as const;
export type Collection = typeof collections[number];
const rowSchema=z.record(z.string(),z.string()).and(z.object({id:z.string().min(1),createdAt:z.iso.datetime(),updatedAt:z.iso.datetime()}));
export const stateSchema=z.object({version:z.literal(1),revision:z.number().int().nonnegative(),settings:z.record(z.string(),z.string()),data:z.object(Object.fromEntries(collections.map(k=>[k,z.array(rowSchema)])) as Record<Collection,z.ZodArray<typeof rowSchema>>),audit:z.array(z.object({at:z.string(),message:z.string()}))});
export type State={version:1;revision:number;settings:Record<string,string>;data:Record<Collection,Row[]>;audit:{at:string;message:string}[]};
export function emptyState():State{return {version:1,revision:0,settings:{name:'Артём Алмазов',rank:'Майор',position:'Заместитель командира БВП',unit:'Батальон военной полиции',number:'12132',theme:'dark',hours:'48',days:'7',verified:'Нет',ruleSource:'',ruleDate:'',template:'{{тип}} № {{номер}}\n\n{{текст}}\n\n{{звание}} {{подписант}}',margin:'20',fontSize:'14',lineHeight:'1.5'},data:Object.fromEntries(collections.map(k=>[k,[]])) as unknown as State['data'],audit:[]};}
export const now=()=>new Date().toISOString();
export const id=()=>crypto.randomUUID();
export function moscow(v:string){return v?new Date(v).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'}):'—';}
export function utc(v:string){return v&&!v.endsWith('Z')&&!/[+-]\d\d:\d\d$/.test(v)?new Date(v+'+03:00').toISOString():v;}
export function localDate(v:string){if(!v)return '';return new Date(new Date(v).getTime()+3*3600000).toISOString().slice(0,16);}
export function deadline(row:Row,hours:number){return new Date(utc(row.incident)).getTime()+hours*3600000;}
export function expiry(row:Row,all:Row[],days:number){const start=new Date(utc(row.signed)).getTime();const later=all.some(x=>x.id!==row.id&&x.person===row.person&&x.status!=='Отменено'&&new Date(utc(x.signed)).getTime()>start&&new Date(utc(x.signed)).getTime()<=start+days*86400000);return {at:start+days*86400000,ambiguous:later};}
export function sanctionState(row:Row,s:State,time=Date.now()){if(row.status!=='Действует')return row.status;const e=expiry(row,s.data.sanctions,+(row.ruleDays||s.settings.days));return e.at<=time?((row.ruleVerified||s.settings.verified)==='Да'&&!e.ambiguous?'Погашено':'Требует решения'):row.status;}
export function activeSanctions(s:State,person?:string){return s.data.sanctions.filter(x=>(!person||x.person===person)&&['Действует','Требует решения'].includes(sanctionState(x,s)));}
export function validateRow(c:Collection,r:Row,s:State){
 if(c==='people'&&s.data.people.some(x=>x.id!==r.id&&x.badge.trim().toLowerCase()===r.badge.trim().toLowerCase()))throw Error('Удостоверение уже существует.');
 if(['documents','investigations'].includes(c)&&s.data[c].some(x=>x.id!==r.id&&x.number===r.number))throw Error('Этот номер уже используется.');
 if(c==='sanctions'){
  if(new Date(utc(r.signed))<new Date(utc(r.incident)))throw Error('Приказ не может предшествовать нарушению.');
  if(new Date(utc(r.incident)).getTime()>Date.now())throw Error('Нарушение не может быть в будущем.');
  if(new Date(utc(r.signed)).getTime()>deadline(r,+(r.ruleHours||s.settings.hours))&&r.court!=='Да')throw Error('Истёк срок применения. Укажите подтверждённое судебное исключение или исправьте даты.');
  if(r.court==='Да'&&!r.courtBasis?.trim())throw Error('Укажите основание судебного исключения.');
  if(s.data.sanctions.some(x=>x.id!==r.id&&!r.conversionRefs?.split(',').includes(x.id)&&x.person===r.person&&x.incident===r.incident&&x.status!=='Отменено'))throw Error('Возможно повторное взыскание за один проступок. Проверьте существующую запись.');
  if((r.status!=='Действует'||r.conversionRefs)&&!r.decision?.trim())throw Error('Для изменения статуса укажите основание решения.');
 }
 if(c==='reports'&&s.data.payments.some(p=>p.reports.split(',').includes(r.id))){const old=s.data.reports.find(x=>x.id===r.id);if(old&&(old.status!==r.status||old.author!==r.author||old.approvedAt!==r.approvedAt))throw Error('Рапорт учтён в выплате. Нельзя менять автора, статус или дату одобрения.');}
 if(c==='promotions'&&r.status==='Одобрено'&&promotionCheck(r,s).length)throw Error('Повышение не прошло обязательные проверки');
 if(c==='laws'&&r.source&&!/^https?:\/\//.test(r.source))throw Error('Источник должен быть ссылкой HTTP(S).');
 if(c==='campaigns'&&(+r.rate<0||new Date(utc(r.end))<=new Date(utc(r.start))))throw Error('Проверьте размер премии и период акции.');
}
export function reportCheck(r:Row,s:State){const issues:string[]=[];if(!r.person)issues.push('Не указан военнослужащий и удостоверение');if(!r.incident)issues.push('Не указаны дата и время нарушения');if(!r.evidence)issues.push('Недостаточно доказательств');if(!r.law||!s.data.laws.some(x=>x.id===r.law))issues.push('Норма отсутствует в базе законодательства');if(r.incident&&Date.now()>deadline(r,+(r.ruleHours||s.settings.hours)))issues.push('Истёк срок: требуется проверка исключений');if(r.authority!=='Подтверждены')issues.push('Требуется решение вышестоящего руководства / проверка полномочий');if(!r.exceptions)issues.push('Не проверены исключения и ограничения по званию');if(s.data.sanctions.some(x=>x.person===r.person&&x.incident===r.incident))issues.push('Возможно повторное взыскание');if(s.settings.verified!=='Да')issues.push('Редакция правил расчёта не подтверждена');return issues;}
export function promotionCheck(r:Row,s:State){const reasons=[];if(activeSanctions(s,r.person).some(x=>x.type==='Выговор'))reasons.push('Имеется действующий выговор или неразрешённый статус');if(!r.criteria)reasons.push('Система повышения не заполнена');if(r.completed!=='Да')reasons.push('Обязательные критерии не подтверждены');if(!r.evidence)reasons.push('Нет подтверждающих материалов');if(s.settings.verified!=='Да')reasons.push('Нужно подтвердить редакцию законодательства');return reasons;}
export function eligibleReports(s:State,c:Row){const used=new Set(s.data.payments.flatMap(p=>p.reports.split(',')));return s.data.reports.filter(r=>r.status==='Одобрен'&&r.approvedAt&&new Date(utc(r.approvedAt))>=new Date(utc(c.start))&&new Date(utc(r.approvedAt))<=new Date(utc(c.end))&&!used.has(r.id));}
export function parseBackup(text:string):State{const s=stateSchema.parse(JSON.parse(text)) as State;for(const c of collections){const ids=s.data[c].map(x=>x.id);if(new Set(ids).size!==ids.length)throw Error('Повторяющиеся ID в резервной копии');}if(!s.settings.name||!Number.isFinite(+s.settings.hours)||+s.settings.hours<=0||!Number.isFinite(+s.settings.days)||+s.settings.days<=0)throw Error('Некорректные настройки');return s;}


export function replaceWarnings(s:State,r:Row){const ids=r.conversionRefs.split(',');const source=s.data.sanctions.filter(x=>ids.includes(x.id));if(ids.length!==3||new Set(ids).size!==3||source.length!==3||source.some(x=>x.person!==r.person||x.type!=='Предупреждение'||sanctionState(x,s)!=='Действует'))throw Error('Нужны ровно три действующих предупреждения одного военнослужащего');if(r.type!=='Выговор'||!r.number||!r.decision)throw Error('Укажите выговор, номер приказа и основание замены');const next=structuredClone(s);for(const x of next.data.sanctions.filter(x=>ids.includes(x.id))){const before={...x,history:''};x.history=JSON.stringify([{at:now(),before},...JSON.parse(x.history||'[]')]);x.status='Заменено выговором';x.decision=`Приказ № ${r.number}: ${r.decision}`;x.replacedBy=r.id;x.updatedAt=now();}return next;}
