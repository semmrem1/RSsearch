import json
from shapely import wkt
from shapely.geometry import mapping
from shapely.ops import transform
from pyproj import Transformer
T=Transformer.from_crs(2056,4326,always_xy=True)
def gj(w):
    g=transform(lambda x,y:T.transform(x,y),wkt.loads(w).simplify(.15)); m=mapping(g)
    r=lambda c:[r(q) for q in c] if isinstance(c[0],(list,tuple)) else [round(c[0],7),round(c[1],7)]
    return {'type':m['type'],'coordinates':r(m['coordinates'])}
chf=lambda v:f"{int(v):,}".replace(',',"'")
D={d['id']:d for d in __import__('rechnen').D}; out=[]
for r in json.load(open('res.json')):
    d=D[r['id']]; t=r['teile']; s=r['score']; hm=r['hm']; ht=f"{hm[0]:g} x {hm[1]:g} m" if hm else ''
    e=round(r['e'])
    if s<10: fz=(r['grund'] if r['mx']>0 or not (r['grund'] or '').startswith('Gr') else 'Nach Abzug der Abstände bleibt kein Platz für ein Haus mit mindestens 6 m Breite'); fk=[dict(name='Haus pro Geschoss',punkte=0,max=35,text=((f'höchstens ca. {e} m², nötig mindestens 75 m²' if e else 'kein Haus platzierbar') if r['e']<75 else f"ca. {e} m² wären möglich, zählt hier aber nicht"))]
    else:
        fz=f"Beispielhaus {ht}, höchstens ca. {e} m² pro Geschoss möglich"
        fk=[dict(name='Haus pro Geschoss',punkte=t[0],max=35,text=f"höchstens ca. {e} m² (ab 120 m² volle Punkte)"),dict(name='Spielraum',punkte=t[1],max=20,text=f"{r['bau']} m² Baubereich nach Abzug aller Abstände"),dict(name='Form',punkte=t[2],max=15,text=f"füllt {round(r['obb']*100)} % des umschliessenden Rechtecks"),dict(name='Garten',punkte=t[3],max=10,text=f"ca. {max(0,r['frei'])} m² frei nach Haus und 60 m² Zufahrt"),dict(name='Budget',punkte=t[4],max=15,text=f"Landwert ca. CHF {chf(r['lw'])}"),dict(name='Baureife',punkte=t[5],max=5,text={'Ueberbaut':'im Zonenplan als überbaut geführt'}.get(d['ub'],d['ub'] or 'keine Angabe'))]
    h=list(r['hin'])
    if s>=10 and d['ub']=='Ueberbaut': h.append('Evtl. Garten oder Parkplatz einer Nachbarliegenschaft')
    det=dict(score=s,stand='2026-12-20',fazit=fz,hinweise=h,faktoren=fk,punkte_roh=s,haus=dict(breite=hm[0] if hm else None,tiefe=hm[1] if hm else None,max_geschoss=e,baubereich=r['bau'],klein=r['kl'],gross=r['gr'],belegt=r['bel'],grenzfall=bool(r.get('grenz')),form=gj(r['haus']) if r['haus'] and s>=10 else None,bereich=gj(r['bwkt']) if r['bwkt'] and r['bau']>20 else None))
    out.append(dict(egrid=d['egrid'],score=s,detail=det))
json.dump(out,open('/home/claude/rssearch/public/geo/baucheck-2026-12-20.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(out),[o['detail']['fazit'] for o in out[:4]])
