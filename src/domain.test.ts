import {describe,it,expect} from 'vitest';
import 'fake-indexeddb/auto';
import {emptyState,validateRow,deadline,sanctionState,expiry,reportCheck,promotionCheck,eligibleReports,replaceWarnings,parseBackup,utc,type Row} from './domain';
import {readState,writeState} from './store';
const row=(extra:Record<string,string>={}):Row=>({id:'1',createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z',person:'p1',incident:'2026-01-01T12:00',signed:'2026-01-02T12:00',status:'Действует',type:'Выговор',...extra});
describe('Дисциплина',()=>{
it('МСК не зависит от часового пояса браузера',()=>expect(utc('2026-01-01T12:00')).toBe('2026-01-01T09:00:00.000Z'));
it('48 часов включая границу',()=>{const s=emptyState();expect(()=>validateRow('sanctions',row({signed:'2026-01-03T12:00'}),s)).not.toThrow();expect(()=>validateRow('sanctions',row({signed:'2026-01-03T12:01'}),s)).toThrow('Истёк срок');expect(deadline(row(),48)).toBe(Date.parse('2026-01-03T09:00Z'));});
it('исключение требует судебного основания',()=>{expect(()=>validateRow('sanctions',row({signed:'2026-01-04T12:00',court:'Да'}),emptyState())).toThrow('основание');expect(()=>validateRow('sanctions',row({signed:'2026-01-04T12:00',court:'Да',courtBasis:'Решение № 1'}),emptyState())).not.toThrow();});
it('7 дней, неподтверждённая редакция, новые взыскания, снятие',()=>{const s=emptyState();s.data.sanctions=[row()];const time=Date.parse('2026-01-10T00:00Z');expect(sanctionState(row(),s,time)).toBe('Требует решения');s.settings.verified='Да';expect(sanctionState(row(),s,time)).toBe('Погашено');s.data.sanctions.push(row({id:'2',signed:'2026-01-04T12:00'}));expect(expiry(row(),s.data.sanctions,7).ambiguous).toBe(true);expect(sanctionState(row(),s,time)).toBe('Требует решения');expect(sanctionState(row({status:'Снято досрочно'}),s,time)).toBe('Снято досрочно');});
it('повторное наказание блокируется',()=>{const s=emptyState();s.data.sanctions=[row()];expect(()=>validateRow('sanctions',row({id:'2'}),s)).toThrow('повторное');});
it('атомарная замена трёх предупреждений с сохранением истории',()=>{const s=emptyState();const date=new Date().toISOString();s.data.sanctions=[1,2,3].map(n=>row({id:String(n),type:'Предупреждение',signed:date}));const replacement=row({id:'4',conversionRefs:'1,2,3',number:'17',decision:'Подтверждено',signed:date});const next=replaceWarnings(s,replacement);expect(next.data.sanctions.every(r=>r.status==='Заменено выговором'&&r.replacedBy==='4'&&r.history)).toBe(true);expect(s.data.sanctions[0].status).toBe('Действует');expect(()=>replaceWarnings(s,{...replacement,conversionRefs:'1,1,2'})).toThrow();});
it('выговор блокирует повышение',()=>{const s=emptyState();s.data.sanctions=[row()];expect(promotionCheck(row(),s).join(' ')).toContain('выговор');});
});
describe('Данные и операции',()=>{
it('дубликат удостоверения',()=>{const s=emptyState();s.data.people=[row({badge:'123'})];expect(()=>validateRow('people',row({id:'2',badge:' 123 '}),s)).toThrow('Удостоверение');});
it('дубликат приказа',()=>{const s=emptyState();s.data.documents=[row({number:'1'})];expect(()=>validateRow('documents',row({id:'2',number:'1'}),s)).toThrow('номер');});
it('проверка рапорта обнаруживает пропуски',()=>{expect(reportCheck(row(),emptyState()).join(' ')).toContain('Недостаточно доказательств');});
it('премии исключают уже оплаченные рапорты',()=>{const s=emptyState();s.data.reports=[row({status:'Одобрен',approvedAt:'2026-01-02T12:00'})];const c=row({start:'2026-01-01T00:00',end:'2026-01-03T00:00'});expect(eligibleReports(s,c)).toHaveLength(1);s.data.payments=[row({reports:'1'})];expect(eligibleReports(s,c)).toHaveLength(0);});
it('резервная копия сохраняет записи и отклоняет неизвестную версию',()=>{const s=emptyState();s.data.people=[row({badge:'123'})];expect(parseBackup(JSON.stringify(s))).toEqual(s);expect(()=>parseBackup('{"version":2}')).toThrow();});
it('IndexedDB сохраняет и защищает от перезаписи старой вкладкой',async()=>{const s=emptyState();s.revision=1;s.data.people=[row({name:'Тест'})];await writeState(s,0);expect((await readState()).data.people[0].name).toBe('Тест');await expect(writeState({...s,revision:2},0)).rejects.toThrow('другой вкладке');});
});
