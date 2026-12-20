const PLACEHOLDERS=['change-me','changeme','your-secret','your_jwt_secret','replace-with','example','placeholder'];
function assertJwtSecret(){
  const s=process.env.JWT_SECRET||'';
  if(s.length<32||PLACEHOLDERS.some(p=>s.toLowerCase().includes(p))){
    console.error('JWT_SECRET is missing, too short, or a placeholder. Set a random secret of at least 32 characters.');
    process.exit(1);
  }
  return s;
}
module.exports={assertJwtSecret};
