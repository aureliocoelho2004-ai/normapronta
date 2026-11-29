// Formata todos os documentos do corpus (e formata de novo o resultado, para testar idempotência)
const fs=require('fs'),path=require('path'),JSZip=require('jszip'),{DOMParser,XMLSerializer}=require('@xmldom/xmldom');
delete require.cache[require.resolve('/home/claude/normapronta/src/core.js')];
const core=require('/home/claude/normapronta/src/core.js');
const IN='/home/claude/corpus/in',OUT='/home/claude/corpus/out',OUT2='/home/claude/corpus/out2';
const only=process.argv[2];
(async()=>{const res={};
for(const f of fs.readdirSync(IN).filter(f=>f.endsWith('.docx')&&(!only||f.includes(only))).sort()){
  const t0=Date.now();
  try{
    const z=await JSZip.loadAsync(fs.readFileSync(path.join(IN,f)));
    const V=process.env.VARIANT==='perfil'?{font:'Arial',margins:{top:2.5,left:3,bottom:2.5,right:2},pageNumPos:'bottom-right',refsAlign:'both',refsLine:1.5,indentCm:1.5,headings:[null,{b:1,caps:1,center:1},{b:1},{b:1},{},{i:1}]}:process.env.VARIANT==='tudo'?{fixMultiTitle:true,fixFootHang:true,fixCIP:true,fixFloatFigs:true,applySuggest:['dupspace','spacepunct','capitulo','placeholder','namecase','profa','natureza','dedtitle','joinlines','softbreak','chaptertitle']}:{};
    const rep=await core.formatDocx(z,V,{DOMParser,XMLSerializer});
    const buf=await z.generateAsync({type:'nodebuffer',compression:'DEFLATE'});fs.writeFileSync(path.join(OUT,f),buf);
    const z2=await JSZip.loadAsync(buf);const rep2=await core.formatDocx(z2,V,{DOMParser,XMLSerializer});
    fs.writeFileSync(path.join(OUT2,f),await z2.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
    res[f]={ms:Date.now()-t0,changes:rep.changes,warnings:rep.warnings,detect:rep.detect,suggest:(rep.suggest||[]).map(s=>s.key+':'+s.count)};
  }catch(e){res[f]={error:String(e.stack||e)};}
}
fs.writeFileSync('/home/claude/corpus/report.json',JSON.stringify(res,null,1));
for(const [f,r] of Object.entries(res))console.log(r.error?'ERRO '+f+' '+r.error.split('\n')[0]:'ok '+f+' '+r.ms+'ms');
})();
