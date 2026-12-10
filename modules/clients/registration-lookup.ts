type Kind = "cep" | "cnpj";
type Json = Record<string, unknown>;
const obj = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
const text = (value: unknown, max=200) => typeof value==="string" || typeof value==="number" ? String(value).trim().slice(0,max) : "";
const digits = (value: unknown) => text(value,100).replace(/\D/g,"");
const phone = (value: unknown) => { const d=digits(value); return d.length===10 || d.length===11 ? d : ""; };
function normalize(kind: Kind, source: string, value: string, data: Json) {
  if(kind==="cep"){
    const city=text(data.localidade ?? data.city,120), state=text(data.uf ?? data.state,2);
    if(!city || !state || digits(data.cep)!==value) return null;
    return {source,address:{postalCode:value,street:text(data.logradouro ?? data.street),district:text(data.bairro ?? data.neighborhood,120),city,state,complement:text(data.complemento,120)}};
  }
  const ws = source==="CNPJ.ws";
  const e=ws?obj(data.estabelecimento):data;
  const name=text(data.razao_social);
  if(!name || digits(e.cnpj)!==value) return null;
  return {source,business:{
    name,tradeName:text(e.nome_fantasia),email:text(e.email,254),
    phone:phone(ws?text(e.ddd1)+text(e.telefone1):e.ddd_telefone_1) || phone(ws?text(e.ddd2)+text(e.telefone2):e.ddd_telefone_2),
    address:{postalCode:digits(e.cep).slice(0,8),street:text(ws?[text(e.tipo_logradouro),text(e.logradouro)].filter(Boolean).join(" "):e.logradouro),number:text(e.numero,30),district:text(e.bairro,120),city:text(ws?obj(e.cidade).nome:e.municipio,120),state:text(ws?obj(e.estado).sigla:e.uf,2),complement:text(e.complemento,120)}
  }};
}
export async function lookupRegistration(kind: Kind,value:string,fetcher:typeof fetch=fetch) {
  if(!/^\d+$/.test(value) || value.length!==(kind==="cep"?8:14)) return {status:400,body:{error:"Documento inválido."}};
  const providers=kind==="cep"?
    [{name:"ViaCEP",url:"https://viacep.com.br/ws/"+value+"/json/"},{name:"BrasilAPI",url:"https://brasilapi.com.br/api/cep/v1/"+value}]:
    [{name:"BrasilAPI",url:"https://brasilapi.com.br/api/cnpj/v1/"+value},{name:"CNPJ.ws",url:"https://publica.cnpj.ws/cnpj/"+value}];
  let missing=0, limited=false;
  for(const p of providers){
    try {
      const r=await fetcher(p.url,{signal:AbortSignal.timeout(6500),cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
      if(r.status===404){missing++;continue;}
      if(r.status===429){limited=true;continue;}
      if(!r.ok)continue;
      const data=obj(await r.json());
      if(data.erro===true || data.erro==="true"){missing++;continue;}
      const normalized=normalize(kind,p.name,value,data);
      if(normalized)return {status:200,body:normalized};
    } catch { /* next provider */ }
  }
  if(missing===providers.length)return {status:404,body:{error:"Registro não encontrado. Confira o número ou preencha manualmente."}};
  return {status:503,body:{error:limited?"Limite temporário de consultas. Tente novamente mais tarde ou preencha manualmente.":"Serviços de consulta indisponíveis. Tente novamente ou preencha manualmente."}};
}
