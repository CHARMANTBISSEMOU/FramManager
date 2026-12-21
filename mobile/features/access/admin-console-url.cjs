'use strict';
function safeConsoleUrl(raw) {
 if(typeof raw!=='string'||!raw)return null;
 try {
  const url=new URL(raw);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!url.hostname.includes('.')||/^\d/.test(url.hostname)||url.port)return null;
  if(url.pathname!=='/'&&url.pathname!=='/admin/')return null;
  return url.href;
 } catch {return null;}
}
module.exports={safeConsoleUrl};
