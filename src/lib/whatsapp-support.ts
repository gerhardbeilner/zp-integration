export function buildSupportHref(number:string|null|undefined,greeting=''):string|null {
  const raw=String(number??'').trim();if(!raw)return null;
  let digits='';
  if(/^https?:\/\//i.test(raw)){
    try{const u=new URL(raw);if(u.hostname==='wa.me')digits=u.pathname.replace(/\D/g,'');else if(u.hostname==='api.whatsapp.com')digits=(u.searchParams.get('phone')??'').replace(/\D/g,'');else return null;}catch{return null;}
  }else{digits=raw.replace(/\D/g,'');}
  if(digits.startsWith('00'))digits=digits.slice(2);
  if(digits.length<6||digits.length>15)return null;
  return `https://wa.me/${digits}${greeting.trim()?`?text=${encodeURIComponent(greeting.trim())}`:''}`;
}
