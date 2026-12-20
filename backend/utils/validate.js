function isValidEmail(email){return typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)}
function cleanString(v,max){if(typeof v!=='string')return null;const s=v.trim();return s&&s.length<=max?s:null}
function optionalString(v,max){if(v===undefined||v===null||v==='')return null;return cleanString(v,max)}
function parseId(v){if(!/^\d+$/.test(String(v)))return null;const n=Number(v);return Number.isSafeInteger(n)&&n>0?n:null}
function parseIntInRange(v,min,max){if(v===undefined||v===null||v==='')return null;if(!/^\d+$/.test(String(v).trim()))return undefined;const n=Number(v);return n>=min&&n<=max?n:undefined}
function escapeLike(s){return s.replace(/[\\%_]/g,'\\$&')}
module.exports={isValidEmail,cleanString,optionalString,parseId,parseIntInRange,escapeLike};
