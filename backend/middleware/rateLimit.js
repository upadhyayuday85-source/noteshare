// Simple in-memory limiter (single instance). For multiple instances use Redis.
function rateLimit({windowMs,max,message='Too many requests. Please try again later.'}){
  const hits=new Map();
  return (req,res,next)=>{
    const now=Date.now(); const key=req.ip||req.socket.remoteAddress||'unknown';
    let rec=hits.get(key);
    if(!rec||now>=rec.reset){rec={count:0,reset:now+windowMs};hits.set(key,rec)}
    rec.count++;
    res.setHeader('RateLimit-Limit',max);
    res.setHeader('RateLimit-Remaining',Math.max(0,max-rec.count));
    if(rec.count>max){res.setHeader('Retry-After',Math.ceil((rec.reset-now)/1000));return res.status(429).json({message})}
    if(hits.size>10000){for(const [k,v] of hits)if(now>=v.reset)hits.delete(k)}
    next();
  };
}
module.exports=rateLimit;
