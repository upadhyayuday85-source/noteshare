const crypto=require('crypto');
function parseCookies(req){const out={};for(const part of String(req.headers.cookie||'').split(';')){const i=part.indexOf('=');if(i>0)out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim());}return out;}
function cookieOpts(httpOnly){const prod=process.env.NODE_ENV==='production';return{httpOnly,secure:prod,sameSite:prod?'none':'lax',path:'/',maxAge:24*60*60*1000};}
function setAuthCookies(res,token){res.cookie('ns_token',token,cookieOpts(true));res.cookie('ns_csrf',crypto.randomBytes(32).toString('hex'),cookieOpts(false));}
function clearAuthCookies(res){const o={...cookieOpts(true),maxAge:0};res.cookie('ns_token','',o);res.cookie('ns_csrf','',{...cookieOpts(false),maxAge:0});}
module.exports={parseCookies,setAuthCookies,clearAuthCookies};
