import json
exec(open('dialogue.py').read())
dur={}
for w in 'HC':
    r=json.load(open(f'm{w}/rapport.json'))['repliques']
    dur[w]=[x['duree'] for x in r]
k={'H':0,'C':0}
extra_after={3:0.45,4:1.0,19:0.25}          # après "Voici…", après "Six.", après "Rien de sensible"
extra_before={5:0.35,7:0.35,10:0.35,12:0.35,14:0.35,16:0.35}  # changement de carte
t=0.35; lines=[]; prev=None
for i,(w,txt,sub) in enumerate(L):
    d=dur[w][k[w]]; k[w]+=1
    if i in extra_before: t+=extra_before[i]
    lines.append({"i":i,"who":w,"start":round(t,3),"end":round(t+d,3),"text":txt,"sub":sub})
    t+=d
    nxt=L[i+1][0] if i+1<len(L) else None
    t+=0.2 if nxt==w else 0.32
    t+=extra_after.get(i,0)
END=round(t+1.6,2)
json.dump({"duree":END,"lines":lines},open('timeline.json','w'),ensure_ascii=False,indent=1)
for w in 'HC':
    json.dump([{"start":l["start"],"max":round(l["end"]-l["start"]+0.15,2),"text":l["text"]} for l in lines if l["who"]==w],open(f'rep_{w}.json','w'),ensure_ascii=False)
for l in lines: print(l['who'],l['start'],l['end'],l['sub'][:40])
print('DUREE',END)
