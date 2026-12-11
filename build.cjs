const fs=require('node:fs');
if(process.env.VERCEL_ENV==='production')throw Error('Design preview only; never deploy as production');
fs.mkdirSync('public-build',{recursive:true});
fs.copyFileSync('index.html','public-build/index.html');
