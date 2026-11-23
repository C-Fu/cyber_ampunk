const fs=require('fs');
const s=fs.readFileSync('index.js','utf8');
for(const name of ['hm','hc','ba']){
  const needle=name+'=[{';const res=[];let i=0;
  while((i=s.indexOf(needle,i))!==-1){res.push(i);i+=needle.length}
  console.log(name,'offsets:',res);
  if(res.length)fs.appendFileSync('missions-defs.js','/* ==== '+name+' @'+res[0]+' ==== */\n'+s.slice(res[0],res[0]+16000)+'\n\n');
}
