const norm = value => String(value??"").toLowerCase().replace(/[^a-z0-9]/g,"");
export function normalizeUnheadedProductGrid(matrix,rowNumbers) {
  const first=matrix.findIndex(row=>row.some(v=>String(v??"").trim()));
  if(first<0)return null;
  const title=matrix[first].filter(v=>String(v??"").trim());
  if(title.length!==1 || /productname|medicinename|companyname|^name$|^product$/.test(norm(title[0])))return null;
  const columns=new Map();
  for(const row of matrix.slice(first+1))row.forEach((v,c)=>{
    if(String(v??"").trim())columns.set(c,(columns.get(c)||0)+1);
  });
  const active=[...columns].filter(([,n])=>n>=3).map(([c])=>c);
  if(active.length<2 || !active.some((c,i)=>i>0&&c-active[i-1]>=2))return null;
  const rows=[],numbers=[];
  for(let i=first+1;i<matrix.length;i++)for(const c of active){
    const name=String(matrix[i][c]??"").trim();
    if(!name)continue;
    let col="",n=c+1;while(n){n--;col=String.fromCharCode(65+n%26)+col;n=Math.floor(n/26);}
    rows.push([name,String(title[0]).trim(),col]);numbers.push(rowNumbers[i]??i+1);
  }
  return {headers:["Product Name","Source Section","Source Column"],rows,rowNumbers:numbers};
}
