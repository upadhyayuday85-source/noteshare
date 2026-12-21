const crypto=require('crypto');
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf){let bits=0,val=0,out='';for(const b of buf){val=(val<<8)|b;bits+=8;while(bits>=5){out+=B32[(val>>>(bits-5))&31];bits-=5;}}if(bits>0)out+=B32[(val<<(5-bits))&31];return out;}
function base32Decode(s){let bits=0,val=0;const out=[];for(const c of s.replace(/=+$/,'').toUpperCase()){const i=B32.indexOf(c);if(i<0)continue;val=(val<<5)|i;bits+=5;if(bits>=8){out.push((val>>>(bits-8))&255);bits-=8;}}return Buffer.from(out);}
function generateSecret(){return base32Encode(crypto.randomBytes(20));}
function codeFor(secret,counter){const msg=Buffer.alloc(8);msg.writeBigUInt64BE(BigInt(counter));const h=crypto.createHmac('sha1',base32Decode(secret)).update(msg).digest();const o=h[h.length-1]&15;const n=((h[o]&127)<<24)|((h[o+1]&255)<<16)|((h[o+2]&255)<<8)|(h[o+3]&255);return String(n%1000000).padStart(6,'0');}
function verify(secret,code){if(!secret||!/^\d{6}$/.test(String(code||'')))return false;const c=Math.floor(Date.now()/30000);for(const d of[-1,0,1]){if(crypto.timingSafeEqual(Buffer.from(codeFor(secret,c+d)),Buffer.from(String(code))))return true;}return false;}
module.exports={generateSecret,verify};
