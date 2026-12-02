/**
 * Registration completion, electronic consent and administrator status view.
 * Add this file to the live teacher-registration Apps Script project.
 * Consent is written only from an authenticated teacher session. Administrators
 * can manage targeting and manual onboarding checks, but cannot write consent.
 */
const TRS_SHEET_ = '講師登録状況';
const TRS_TAMAKI_CODE_ = '7097';
const TRS_PRIVACY_VERSION_ = '20261202-web';
const TRS_PLEDGE_VERSION_ = '20261202-web';
const TRS_ATTENDANCE_API_ = 'https://script.google.com/macros/s/AKfycbwP-pEDbbHB-Ec2xO7BFiVYqwpveTnNVmPJkNV08MPD8iAHHq4S7zPyVxDwFEmaHI9-/exec';
const TRS_HEADERS_ = ['講師番号','講師氏名','所属校舎','確認対象','初回登録日','個人情報保護方針版','個人情報保護方針同意日時','誓約書版','誓約書同意日時','はじめての登録','管理者による登録許可','公式LINE通知登録','加瀬先生の個人LINE登録','名札印刷・出退勤方法の確認','更新日時','対象理由'];
const TRS_MANUAL_FIELDS_ = {
  firstRegistration: 9,
  adminApproved: 10,
  officialLine: 11,
  kaseLine: 12,
  nameTagAttendance: 13
};

function trsBool_(value){return value===true||String(value).toLowerCase()==='true'||String(value)==='1'||String(value)==='済';}
function trsIso_(value){return value instanceof Date&&!isNaN(value.getTime())?value.toISOString():String(value||'');}
function trsSheet_(){
  const book=SpreadsheetApp.openById(TR_SHEET_ID_);
  let sheet=book.getSheetByName(TRS_SHEET_);
  if(!sheet){
    sheet=book.insertSheet(TRS_SHEET_);
    sheet.getRange(1,1,1,TRS_HEADERS_.length).setValues([TRS_HEADERS_]);
    sheet.setFrozenRows(1);
    sheet.hideSheet();
  }
  const headers=sheet.getRange(1,1,1,TRS_HEADERS_.length).getDisplayValues()[0];
  if(headers.join('\u0001')!==TRS_HEADERS_.join('\u0001'))throw new Error('Teacher registration status headers changed');
  return sheet;
}
function trsRows_(sheet){
  const count=Math.max(0,sheet.getLastRow()-1);
  return count?sheet.getRange(2,1,count,TRS_HEADERS_.length).getValues():[];
}
function trsFind_(sheet,code){
  let found=0;
  trsRows_(sheet).forEach(function(row,index){
    if(String(row[0]).trim()===code){if(found)throw new Error('Duplicate teacher registration status');found=index+2;}
  });
  return found;
}
function trsMaster_(code){
  const sheet=trSheet_(),row=trFind_(sheet,code);
  const values=sheet.getRange(row,1,1,18).getValues()[0];
  const display=sheet.getRange(row,1,1,18).getDisplayValues()[0];
  return {sheet:sheet,row:row,values:values,display:display};
}
function trsCreateRow_(sheet,master,target,reason,firstDate){
  const row=sheet.getLastRow()+1;
  const values=Array(TRS_HEADERS_.length).fill('');
  values[0]=String(master.display[0]).trim();
  values[1]=String(master.display[1]).trim();
  values[2]=String(master.display[17]).trim();
  values[3]=!!target;
  values[4]=firstDate||master.values[6]||new Date();
  values[14]=new Date();
  values[15]=reason||'';
  sheet.getRange(row,1,1,values.length).setValues([values]);
  return {row:row,values:values};
}
function trsRecord_(code,options){
  const master=trsMaster_(code),sheet=trsSheet_();
  let row=trsFind_(sheet,code),values;
  if(row)values=sheet.getRange(row,1,1,TRS_HEADERS_.length).getValues()[0];
  else if(options&&options.create){
    const created=trsCreateRow_(sheet,master,!!options.target,options.reason,options.firstDate);
    row=created.row;values=created.values;
  }else values=Array(TRS_HEADERS_.length).fill('');
  return {master:master,sheet:sheet,row:row,values:values};
}
function trsEnsureTamaki_(){
  const record=trsRecord_(TRS_TAMAKI_CODE_,{create:false});
  if(record.row)return record;
  return trsRecord_(TRS_TAMAKI_CODE_,{create:true,target:true,reason:'既存特例（口座登録完了まで）'});
}
function trsCompletion_(master){
  const v=master.values,d=master.display;
  const bankCode=String(d[7]||'').trim();
  return {
    basic:!!(String(d[1]).trim()&&String(d[2]).trim()&&String(d[4]).trim()&&String(d[5]).trim()&&String(d[11]).trim()&&String(d[15]).trim()),
    bank:!!(bankCode&&String(d[8]).trim()&&String(d[10]).trim()&&(bankCode==='9900'||String(d[9]).trim())),
    myNumber:!!String(d[14]).trim()
  };
}
function trsStatusFromRecord_(record){
  const code=String(record.master.display[0]).trim(),completion=trsCompletion_(record.master),r=record.values;
  const target=record.row?trsBool_(r[3]):false;
  const privacy=!!(r[5]&&r[6]),pledge=!!(r[7]&&r[8]);
  const required=code===TRS_TAMAKI_CODE_?{bank:completion.bank}:{basic:completion.basic,bank:completion.bank,myNumber:completion.myNumber,privacy:privacy,pledge:pledge};
  const complete=target&&Object.keys(required).every(function(key){return required[key];});
  const firstDate=record.row?r[4]:record.master.values[6];
  const firstMs=firstDate instanceof Date?firstDate.getTime():new Date(firstDate||0).getTime();
  const overdue=target&&!complete&&Number.isFinite(firstMs)&&firstMs>0&&Date.now()-firstMs>=3*24*60*60*1000;
  const missing=Object.keys(required).filter(function(key){return !required[key];});
  return {
    code:code,name:String(record.master.display[1]).trim(),school:String(record.master.display[17]).trim(),target:target,
    basic:completion.basic,bank:completion.bank,myNumber:completion.myNumber,
    privacyConsent:privacy,privacyConsentAt:trsIso_(r[6]),privacyVersion:String(r[5]||''),
    pledgeConsent:pledge,pledgeConsentAt:trsIso_(r[8]),pledgeVersion:String(r[7]||''),
    firstRegistrationAt:trsIso_(firstDate),overall:target?(complete?'完了':'要確認'):'対象外',attention:target&&!complete,overdue:overdue,missing:missing,
    manual:{firstRegistration:trsBool_(r[9]),adminApproved:trsBool_(r[10]),officialLine:trsBool_(r[11]),kaseLine:trsBool_(r[12]),nameTagAttendance:trsBool_(r[13])},
    documentVersions:{privacy:TRS_PRIVACY_VERSION_,pledge:TRS_PLEDGE_VERSION_}
  };
}
function trRegistrationStatus_(code){
  code=trCode_(code);
  const record=code===TRS_TAMAKI_CODE_?trsEnsureTamaki_():trsRecord_(code,{create:false});
  return trsStatusFromRecord_(record);
}
function trRegistrationTrackNew_(code){
  const record=trsRecord_(trCode_(code),{create:true,target:true,reason:'新規承認',firstDate:new Date()});
  record.values[1]=String(record.master.display[1]).trim();record.values[2]=String(record.master.display[17]).trim();
  record.values[3]=true;record.values[4]=record.values[4]||new Date();record.values[9]=true;record.values[10]=true;record.values[14]=new Date();record.values[15]='新規承認';
  record.sheet.getRange(record.row,1,1,TRS_HEADERS_.length).setValues([record.values]);
  return trsStatusFromRecord_(record);
}
function trRegistrationConsent_(body){
  const session=trSession_(body),type=String(body.documentType||''),version=String(body.documentVersion||'');
  const spec=type==='privacy'?{version:TRS_PRIVACY_VERSION_,versionColumn:5,dateColumn:6}:type==='pledge'?{version:TRS_PLEDGE_VERSION_,versionColumn:7,dateColumn:8}:null;
  if(!spec||version!==spec.version)trError_('書類の版を確認してください。画面を再読み込みしてください。');
  if(body.agreed!==true)trError_('「同意する」にチェックを入れてください。');
  const record=trsRecord_(session.code,{create:true,target:false,reason:'任意の電子同意'});
  if(!record.values[spec.dateColumn]){
    record.values[1]=String(record.master.display[1]).trim();record.values[2]=String(record.master.display[17]).trim();
    record.values[spec.versionColumn]=spec.version;record.values[spec.dateColumn]=new Date();record.values[14]=new Date();
    record.sheet.getRange(record.row,1,1,TRS_HEADERS_.length).setValues([record.values]);
  }
  return {ok:true,registrationStatus:trsStatusFromRecord_(record)};
}
function trRegistrationAdminList_(body,staff){
  taRequireAdmin_(staff);trsEnsureTamaki_();
  const master=trSheet_(),count=Math.max(0,master.getLastRow()-4);
  if(!count)return {ok:true,teachers:[]};
  const values=master.getRange(5,1,count,18).getValues(),display=master.getRange(5,1,count,18).getDisplayValues();
  const statusSheet=trsSheet_(),statusRows=trsRows_(statusSheet),byCode={};
  statusRows.forEach(function(row){byCode[String(row[0]).trim()]=row;});
  const teachers=[];
  values.forEach(function(row,index){
    const code=String(display[index][0]||'').trim();if(!/^7\d{3}$/.test(code))return;
    const record={master:{values:row,display:display[index]},sheet:statusSheet,row:0,values:byCode[code]||Array(TRS_HEADERS_.length).fill('')};
    if(byCode[code])record.row=1;
    teachers.push(trsStatusFromRecord_(record));
  });
  return {ok:true,teachers:teachers};
}
function trRegistrationAdminTarget_(body,staff){
  taRequireAdmin_(staff);const code=trCode_(body.teacherCode),target=body.target===true;
  const record=trsRecord_(code,{create:true,target:target,reason:target?'管理者追加':'管理者解除'});
  record.values[1]=String(record.master.display[1]).trim();record.values[2]=String(record.master.display[17]).trim();record.values[3]=target;
  record.values[4]=record.values[4]||record.master.values[6]||new Date();record.values[14]=new Date();record.values[15]=target?'管理者追加':'管理者解除';
  record.sheet.getRange(record.row,1,1,TRS_HEADERS_.length).setValues([record.values]);
  return {ok:true,registrationStatus:trsStatusFromRecord_(record)};
}
function trRegistrationAdminChecklist_(body,staff){
  taRequireAdmin_(staff);const code=trCode_(body.teacherCode),field=String(body.field||''),column=TRS_MANUAL_FIELDS_[field];
  if(column===undefined)trError_('確認項目を選び直してください。');
  const record=trsRecord_(code,{create:true,target:false,reason:'管理者確認'});
  record.values[1]=String(record.master.display[1]).trim();record.values[2]=String(record.master.display[17]).trim();record.values[column]=body.value===true;record.values[14]=new Date();
  record.sheet.getRange(record.row,1,1,TRS_HEADERS_.length).setValues([record.values]);
  return {ok:true,registrationStatus:trsStatusFromRecord_(record)};
}
function trRegistrationPortalStatus_(body){
  const token=String(body.attendanceToken||'');
  if(token.length>2048)trError_('ログイン状態を確認できません。');
  const match=token.match(/^(7\d{3})\./);if(!match)trError_('授業報告へログインしてください。');
  const response=UrlFetchApp.fetch(TRS_ATTENDANCE_API_,{method:'post',contentType:'text/plain;charset=UTF-8',payload:JSON.stringify({action:'attendanceHistory',token:token}),muteHttpExceptions:true,followRedirects:true});
  if(response.getResponseCode()!==200)trError_('ログイン状態を確認できません。');
  let result;try{result=JSON.parse(response.getContentText());}catch(e){trError_('ログイン状態を確認できません。');}
  if(!result||result.status!=='ok')trError_('授業報告へログインしてください。');
  return {ok:true,registrationStatus:trRegistrationStatus_(match[1])};
}
