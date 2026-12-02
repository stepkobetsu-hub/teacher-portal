import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source=fs.readFileSync(new URL('../gas/TeacherRegistrationStatus.gs',import.meta.url),'utf8');
const masterRows=Array.from({length:12},()=>Array(37).fill(''));
masterRows[3]=['コード','氏名','よみ','在籍','〒','住所','雇い入れ日','銀行','記号（支店）','種別','口座番号','生年月日','','','マイナンバー','メールアドレス','','主な教室'];
masterRows[4]=[7096,'既存 完了','キゾン カンリョウ',1,'1234567','住所',new Date('2025-01-01'),'0001','002','普通','1234567',new Date('2000-01-01'),'','','123456789012','old@example.invalid','','神領校'];
masterRows[5]=[7097,'玉木 翔','タマキ ショウ',1,'1234567','住所',new Date('2025-01-01'),'','','','',new Date('2000-01-01'),'','','123456789012','tamaki@example.invalid','','神領校'];
masterRows[6]=[7098,'新人 講師','シンジン コウシ',1,'','','','','','','',new Date('2001-02-03'),'','','','new@example.invalid','','大手町校'];
let statusRows=[];
function range(rows,row,col,height=1,width=1){return {
  getValues:()=>Array.from({length:height},(_,i)=>(rows[row-1+i]||[]).slice(col-1,col-1+width)),
  getDisplayValues:()=>Array.from({length:height},(_,i)=>(rows[row-1+i]||[]).slice(col-1,col-1+width).map(v=>v instanceof Date?v.toISOString().slice(0,10):String(v??''))),
  setValues(values){values.forEach((line,i)=>{rows[row-1+i]??=[];line.forEach((value,j)=>rows[row-1+i][col-1+j]=value);});return this;}
};}
const master={getSheetId:()=>2020620808,getLastRow:()=>7,getRange:(...args)=>range(masterRows,...args)};
let status=null;
const book={getSheetByName:name=>name==='講師マスター'?master:name==='講師登録状況'?status:null,insertSheet:()=>{
  statusRows=[];status={getLastRow:()=>Math.max(1,statusRows.length),getRange:(...args)=>range(statusRows,...args),setFrozenRows(){},hideSheet(){}};return status;
}};
const ctx=vm.createContext({Date,JSON,Object,Array,String,Number,Math,RegExp,Error,
  TR_SHEET_ID_:'master',SpreadsheetApp:{openById:()=>book},
  trSheet_:()=>master,trFind_:(sheet,code)=>({7096:5,7097:6,7098:7}[code]||0),
  trCode_:value=>{const code=String(value);if(!/^7\d{3}$/.test(code))throw new Error('bad code');return code;},
  trSession_:body=>{if(body.token!=='teacher-token')throw new Error('login');return {code:'7098'};},
  trError_:message=>{const error=new Error(message);error.trUser=true;throw error;},
  taRequireAdmin_:staff=>{if(staff.permissionLevel!=='2')throw new Error('admin');},
  UrlFetchApp:{fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({status:'ok',rows:[]})})}
});
vm.runInContext(source,ctx);

const existing=ctx.trRegistrationStatus_('7096');
assert.equal(existing.overall,'対象外');assert.equal(existing.attention,false);
const tamaki=ctx.trRegistrationStatus_('7097');
assert.equal(tamaki.target,true);assert.equal(tamaki.bank,false);assert.equal(tamaki.attention,true);assert.deepEqual([...tamaki.missing],['bank']);

let newcomer=ctx.trRegistrationTrackNew_('7098');
assert.equal(newcomer.target,true);assert.equal(newcomer.manual.firstRegistration,true);assert.equal(newcomer.manual.adminApproved,true);
assert.equal(newcomer.attention,true);assert(newcomer.missing.includes('privacy')&&newcomer.missing.includes('pledge'));
assert.throws(()=>ctx.trRegistrationConsent_({token:'teacher-token',documentType:'privacy',documentVersion:'20261202-web'}), /チェック/);
newcomer=ctx.trRegistrationConsent_({token:'teacher-token',documentType:'privacy',documentVersion:'20261202-web',agreed:true}).registrationStatus;
assert.equal(newcomer.privacyConsent,true);assert.equal(newcomer.pledgeConsent,false);
assert.equal(newcomer.privacyVersion,'20261202-web');
assert.throws(()=>ctx.trRegistrationConsent_({token:'bad',documentType:'pledge',documentVersion:'20261202-web',agreed:true}));
assert.throws(()=>ctx.trRegistrationConsent_({token:'teacher-token',documentType:'pledge',documentVersion:'wrong'}));
newcomer=ctx.trRegistrationConsent_({token:'teacher-token',documentType:'pledge',documentVersion:'20261202-web',agreed:true}).registrationStatus;
assert.equal(newcomer.pledgeConsent,true);
const storedRow=statusRows.find(row=>row[0]==='7098');
storedRow[7]='200119-11';
const oldDate=storedRow[8].toISOString();
const existingConsent=ctx.trRegistrationConsent_({token:'teacher-token',documentType:'pledge',documentVersion:'20261202-web',agreed:true}).registrationStatus;
assert.equal(existingConsent.pledgeVersion,'200119-11');
assert.equal(existingConsent.pledgeConsentAt,oldDate);
const list=ctx.trRegistrationAdminList_({}, {permissionLevel:'2'}).teachers;
assert.equal(list.length,3);assert(list.every(row=>!('accountNumber' in row)&&!('myNumberValue' in row)));
assert.throws(()=>ctx.trRegistrationAdminList_({}, {permissionLevel:'1'}));
const portal=ctx.trRegistrationPortalStatus_({attendanceToken:'7097.signed-session'});
assert.equal(portal.registrationStatus.code,'7097');assert.equal(portal.registrationStatus.attention,true);
console.log('Registration targeting, Tamaki exception, consent authorization, admin redaction and portal authentication passed.');
