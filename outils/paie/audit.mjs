// Audit de js/paie-calcul.js : des salariés inventés, tirés au sort, recalculés
// par une formule indépendante du moteur de l'Urssaf, avec les taux officiels
// de 2026 écrits en clair (Urssaf, PRO BTP, art. D241-7 et D241-10, BOFiP).
// Lancer : node audit.mjs [nombre de cas]. Aucune ligne d'écart = tout est juste.
import Engine from 'publicodes'; import regles from 'modele-social';
import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const src=new URL('../../js/paie-calcul.js',import.meta.url);
const bac={module:{exports:{}}};bac.exports=bac.module.exports;vm.runInNewContext(readFileSync(src,'utf8'),bac);
const P=bac.module.exports,mo=new Engine(regles,{logger:{log(){},warn(){},error(){}}});
const c=n=>Math.round((n+1e-9)*100)/100,r4=n=>Math.round(n*1e4)/1e4;
const G25=[[1620,0],[1683,.5],[1791,1.3],[1911,2.1],[2042,2.9],[2151,3.5],[2294,4.1],[2714,5.3],[3107,7.5],[3539,9.9],[3983,11.9]],G26=[[1635,0],[1698,.5],[1807,1.3],[1928,2.1],[2060,2.9],[2170,3.5],[2315,4.1],[2738,5.3],[3135,7.5],[3571,9.9],[4019,11.9]];
// Calcul indépendant du moteur : taux Urssaf, PRO BTP, FNTP, D.241-7, BOFiP.
function attendu(r,e,s,m){
 const B=r.brut,bat=e.activite==='batiment',cad=s.categorie==='cadre',eta=bat&&s.categorie==='etam',pet=e.effectif==='moins de 11',v=x=>P.nb(x);
 const mS=v(s.mutuelle_sal),mE=v(s.mutuelle_emp),pS=c(B*v(s.prev_sal)/100),pE=c(B*v(s.prev_emp)/100);
 const ifc=bat&&s.categorie==='ouvrier'&&Math.abs(v(s.prev_emp)-1.72)<1e-9?c(B*.006):0;
 const psc=c(mE+pE-ifc),hs=r.heuresSupEur,bhs=c(hs*.9825),base=c(B*.9825+psc-bhs);
 const nd=c(base*.029),nh=c(bhs*.097);
 const sal=c(B*.069)+c(B*.004)+c(B*(eta?.0426:.0401))+(cad?c(B*.00024):0)+mS+pS+c(base*.068)+nd+nh;
 const net=c(sal-c(hs*.1131));
 const x={cotisationsNettes:net,netAvantImpot:c(B-net),netImposable:c(B-net+nd+nh+mE-hs)};
 x.montantNetSocial=c(B-net+((m.date_paiement||'')>='2027'?psc:0));
 const mj=1,at=v(e.taux_atmp);
 const T=[13,at,8.55,2.11,eta?5.76:6.01,5.25,4.25,.3,.016,cad?.036:0,.1*mj,(pet?.55:1)*mj,.68*mj,s.contrat==='CDD'?mj:0,v(e.taux_vm)*mj,v(e.taux_conv),bat?r.lignes.find(l=>l.id==='caisse').tauxEmp+.11*1.1314:0].reduce((a,b)=>a+b,0);
 x.totalEmp=c(B*T/100+mE+pE+(pet?0:psc*.08));
 const S=12.02*r.heures,maj=bat?100/90:1,somme=(13+8.55+2.11+5.25+.1+.3+4+Math.min(at,.49)+(eta?5.76:6.01))/100;
 const Td=Math.min(.3781,somme-.02);
 x.rgdu=B>=3*S?0:c(B*Math.min(r4(.02+Td),r4((.02+Td*Math.pow(Math.max(0,.5*(3*S/B-1)),1.75))*maj)));
 const g=((m.date_paiement||m.mois+'-28')<'2026-05-01')?G25:G26;
 x.tauxPas=s.pas_type==='personnalise'?v(s.pas_taux):(g.find(t=>x.netImposable<t[0])||[0,99])[1];
 return x;}
let seed=7;const R=()=>(seed=(seed*48271)%2147483647)/2147483647,ch=a=>a[Math.floor(R()*a.length)],en=(a,b)=>Math.round((a+R()*(b-a))*100)/100;
const ec={},refus={};let n=0,ok=0,ex={};
const N=+process.argv[2]||1500;
for(let i=0;i<N;i++){
 const bat=R()<.6,cat=ch(['ouvrier','etam','cadre']),mm=String(1+Math.floor(R()*12)).padStart(2,'0'),h=ch([35,35,39,37,24,20,43,45]);
 const e={activite:bat?'batiment':'autre',caisse:ch(P.CAISSES)[0],effectif:ch(['moins de 11','11 à 19','20 à 49']),taux_atmp:en(.7,9),lieu:'metropole'};
 if(e.effectif!=='moins de 11'&&R()<.5)e.taux_vm=en(.3,2);
 const pv=bat?P.PREVOYANCE_BTP[cat]:{sal:R()<.5?0:.5,emp:cat==='cadre'?1.5:ch([0,.5])};
 const ho=R()<.5,tx=en(12.51,25);
 const s={categorie:cat,contrat:R()<.2?'CDD':'CDI',entree:'2024-03-01',fin:'2027-06-30',type_salaire:ho?'horaire':'mensuel',salaire:ho?tx:c(tx*Math.min(h,35)*52/12),heures_hebdo:h,mutuelle_sal:en(0,60),mutuelle_emp:en(60,90),prev_sal:pv.sal,prev_emp:pv.emp,pas_type:R()<.6?'neutre':'personnalise',pas_taux:en(0,15)};
 const m={mois:'2026-'+mm,date_paiement:'2026-'+mm+'-28'};
 if(h>=35&&R()<.4){m.hs1=en(0,12);m.hs2=R()<.3?en(0,4):0}
 if(R()<.3)m.primes=[{libelle:'Prime',montant:en(10,600)}];
 if(R()<.25){m.heures_mois=c(h*4.4);m.absences=[{motif:'sans_solde',heures:en(1,h),du:m.mois+'-03',au:m.mois+'-08'}]}
 if(R()<.25){m.heures_mois=c(h*4.4);m.conges_heures=en(1,h);m.conges_du=m.mois+'-10';m.conges_au=m.mois+'-15'}
 const r=P.calculer(mo,e,s,m);n++;
 if(r.refus.length){r.refus.forEach(t=>{const k=t.replace(/[\d ,.]+ ?€?/g,'#').slice(0,70);refus[k]=(refus[k]||0)+1});continue}
 ok++;const a=attendu(r,e,s,m);
 for(const k in a){const d=c(r[k]-a[k]);if(Math.abs(d)>(k==='totalEmp'?.1:k==='rgdu'?.16:.03)){const q=k+' | '+(bat?'BTP '+cat:'autre')+(k==='totalEmp'||k==='rgdu'?' '+e.effectif:'');(ec[q]=ec[q]||{n:0,max:0});ec[q].n++;if(Math.abs(d)>Math.abs(ec[q].max)){ec[q].max=d;ex[q]={i,mois:m.mois,brut:r.brut,obtenu:r[k],attendu:a[k]}}}}
}
console.log(n,'cas,',ok,'calculés');console.log('Refus',refus);
for(const k of Object.keys(ec).sort())console.log(k,ec[k].n,'écart max',ec[k].max,JSON.stringify(ex[k]));
process.exit(Object.keys(ec).length ? 1 : 0);
