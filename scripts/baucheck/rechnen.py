import json,math,re,sys
import numpy as np, shapely
from shapely import wkt,affinity
from shapely.geometry import box,LineString,Polygon,MultiLineString,Point
from shapely.ops import unary_union,polygonize
from multiprocessing import Pool
t=json.load(open('raw.json'))['result']; i=t.index('[{"d"'); D=json.JSONDecoder().raw_decode(t[i:])[0][0]['d']
# Grenzabstaende: (klein, gross, belegt)
def regel(bfs,z,gs):
    w3=(gs or 2)>=3
    if bfs==295:
        k=re.sub(r'[^0-9.]','',z.split('/')[0]); return {'1.2':(4,8),'1.6':(4,8),'1.9':(4,10),'2.5':(4,10),'2.7':(5,12),'3.3':(5,15)}[k]+(True,)
    if bfs==293: return ((5,10) if w3 else (4,8) if '30' in z else (5,8))+(True,)
    if bfs==158: return ((5,10) if w3 else (4,8) if '1.9' in z else (5,8))+(True,)
    if bfs==138: return ((5,10) if w3 else (4,8))+(True,)
    if bfs==177: return ((5,10) if w3 else (5,9))+(True,)
    if bfs==198: return (5,5,z=='W2/40')
    if bfs==137: return (5,10,False)
    if bfs==3340 or bfs>1300: return ((5,10) if w3 else (4,8))+(False,)
    return ((5,10) if w3 else (5,8))+(False,)
FREI={138,295}
S=.25
def grid(R,x0,y0,nx,ny):
    xs=x0+S*(np.arange(nx)+.5); ys=y0+S*(np.arange(ny)+.5); X,Y=np.meshgrid(xs,ys)
    if R.is_empty: return np.zeros((ny,nx),bool)
    return shapely.contains_xy(R,X,Y)
def integ(m): return np.pad(m.astype(np.int32).cumsum(0).cumsum(1),((1,0),(1,0)))
def lauf(q):  # freie Zellen nach unten (-y), inkl. Nachbarzelle
    r=np.zeros(q.shape,np.int32); a=np.zeros(q.shape[1],np.int32)
    for j in range(q.shape[0]): r[j]=a; a=np.where(q[j],a+1,0)
    return r
def rechne(p,alt=None):
    P=wkt.loads(p['wkt']).buffer(0)
    if P.geom_type!='Polygon': P=max(P.geoms,key=lambda g:g.area)
    kl,gr,bel=regel(p['bfs'],p['zone'],p['gs'])
    if alt: kl,gr=alt
    lc={k:wkt.loads(v).buffer(0) for k,v in (p['lc'] or {}).items()}
    ch=p['bfs']<1300; sd=6 if ch else 4
    str_=unary_union([lc[k] for k in ('Strasse_Weg','Trottoir','Verkehrsinsel') if k in lc]) if any(k in lc for k in ('Strasse_Weg','Trottoir')) else Polygon()
    LI=[]; K=P; wald_linie=False; bau_linie=False
    for l,w in (p['li'] or []):
        g=wkt.loads(w)
        if g.geom_type.endswith('Polygon'): K=K.difference(g); continue
        if 'Wald' in l: wald_linie=True
        if 'Baulinie' in l: bau_linie=True
        LI+=[g] if g.geom_type=='LineString' else [q for q in getattr(g,'geoms',[]) if q.geom_type=='LineString']
    if LI and not K.is_empty:
        LI=[LineString([(c[0]+(c[0]-d[0])/max(math.dist(c,d),1e-6)*.3,c[1]+(c[1]-d[1])/max(math.dist(c,d),1e-6)*.3) for c,d in [(q.coords[0],q.coords[1])]]+list(q.coords)+[(c[0]+(c[0]-d[0])/max(math.dist(c,d),1e-6)*.3,c[1]+(c[1]-d[1])/max(math.dist(c,d),1e-6)*.3) for c,d in [(q.coords[-1],q.coords[-2])]]) for q in LI if len(q.coords)>1]
        KK=max(K.geoms,key=lambda a:a.area) if K.geom_type!='Polygon' else K
        pc=[q for q in polygonize(unary_union(LI+[KK.boundary])) if KK.contains(q.representative_point())]
        if len(pc)>1:
            K=max(pc,key=lambda a:a.area)
            if bau_linie and not str_.is_empty:
                nass=unary_union([str_]+[lc[k] for k in ('geschlossener_Wald','Gewaesser_fliessendes','Gewaesser_stehendes') if k in lc]).buffer(1)
                ko=lambda a:a.boundary.intersection(nass).length/a.area
                gq=[a for a in pc if a.area>=60 and ko(a)<.5*ko(K) and (not wald_linie or a.area>.4*K.area)]
                if gq: K=max(gq,key=lambda a:a.area)
    if K.geom_type!='Polygon' and not K.is_empty: K=max(K.geoms,key=lambda a:a.area)
    # Randsegmente klassieren
    co=list(P.exterior.coords); st=[];na=[]
    ccw=P.exterior.is_ccw
    for a,b in zip(co,co[1:]):
        L=math.hypot(b[0]-a[0],b[1]-a[1])
        if L<.02: continue
        n=max(1,int(L//2)); nx_,ny_=((b[1]-a[1])/L,-(b[0]-a[0])/L) if ccw else (-(b[1]-a[1])/L,(b[0]-a[0])/L)
        for q in range(n):
            u=(a[0]+(b[0]-a[0])*q/n,a[1]+(b[1]-a[1])*q/n); v=(a[0]+(b[0]-a[0])*(q+1)/n,a[1]+(b[1]-a[1])*(q+1)/n)
            m=Point((u[0]+v[0])/2+nx_*1.0,(u[1]+v[1])/2+ny_*1.0)
            (st if (not str_.is_empty and str_.contains(m)) else na).append(LineString([u,v]))
    B=K
    if na: B=B.difference(unary_union(na).buffer(kl))
    if st:
        s=unary_union(st)
        if K.area<P.area-1: s=s.intersection(K.buffer(.3))
        if not s.is_empty: B=B.difference(s.buffer(sd))
    if not str_.is_empty: B=B.difference(str_)
    if 'geschlossener_Wald' in lc and not wald_linie: B=B.difference(lc['geschlossener_Wald'].buffer(15))
    for k in ('Gewaesser_fliessendes','Gewaesser_stehendes'):
        if k in lc: B=B.difference(lc[k].buffer(5))
    B=B.buffer(0)
    strant=str_.intersection(P).area/P.area if not str_.is_empty else 0
    bef=(lc['uebrige_befestigte'].intersection(P).area/P.area if 'uebrige_befestigte' in lc else 0)
    # Vorland, in dem der grosse Abstand liegen darf: Parzelle plus Strassenseite
    Q=P if not st else unary_union([P.buffer(.02)]+[g.buffer(15,cap_style='flat') for g in st])
    c=P.centroid; best=None; haus=None; cand=[]
    if not B.is_empty and B.area>20:
        an=[]
        for a,b in sorted(zip(co,co[1:]),key=lambda s:-math.hypot(s[1][0]-s[0][0],s[1][1]-s[0][1])):
            w=math.degrees(math.atan2(b[1]-a[1],b[0]-a[0]))%90
            if all(min(abs(w-x),90-abs(w-x))>6 for x in an): an.append(w)
            if len(an)==3: break
        an.append((math.degrees(math.atan2(*(lambda e:(e[1][1]-e[0][1],e[1][0]-e[0][0]))(list(B.minimum_rotated_rectangle.exterior.coords)[:2])))%90) if B.minimum_rotated_rectangle.geom_type=='Polygon' else 0)
        sizes=sorted({(w/2,h/2) for w in range(12,29) for h in range(12,29) if max(w,h)/min(w,h)<=2},key=lambda s:-s[0]*s[1])
        for a in an:
            BR=affinity.rotate(B,-a,origin=c); QR=affinity.rotate(Q,-a,origin=c); x0,y0,x1,y1=BR.bounds
            for k in range(4):
                # Richtung k: Vorland zeigt nach unten im um k*90 gedrehten System
                nw=a+k*90-90; ab=abs((nw+90+180)%360-180)
                if gr>kl and p['bfs'] not in FREI and ab>67.5: continue
                if gr==kl and k>0: continue
                Bk=affinity.rotate(BR,-90*k,origin=c); Qk=affinity.rotate(QR,-90*k,origin=c)
                bx=Bk.bounds; pad=gr+1; X0,Y0=bx[0],bx[1]-pad; nx=int((bx[2]-X0)/S)+1; ny=int((bx[3]-Y0)/S)+1
                I=integ(grid(Bk,X0,Y0,nx,ny)); r=lauf(grid(Qk,X0,Y0,nx,ny)); G=np.pad((r>=int(gr/S)-1).astype(np.int32).cumsum(1),((0,0),(1,0)))
                cand.append((a,k,X0,Y0,I,G,r))
        def test(cd,w,h):
            a,k,X0,Y0,I,G,r=cd; W,H=int(w/S),int(h/S)
            if I.shape[0]<=H or I.shape[1]<=W: return None
            m=(I[H:,W:]-I[:-H,W:]-I[H:,:-W]+I[:-H,:-W])==W*H
            if gr>kl: m&=(G[:m.shape[0],W:]-G[:m.shape[0],:-W])==W
            return m if m.any() else None
        def poly(cd,w,h,j,i):
            a,k,X0,Y0=cd[:4]; return affinity.rotate(box(X0+i*S,Y0+j*S,X0+i*S+w,Y0+j*S+h),90*k+a,origin=c)
        mx=0
        for w,h in sizes:
            if any(test(cd,w,h) is not None for cd in cand): mx=w*h; mw,mh=w,h; break
    else: mx=0
    # Ausnuetzung: hoechstens Geschossflaeche bei 2 Geschossen (1 in eingeschossigen Zonen)
    n=1 if p['gs']==1 else 2
    lim=999
    if p['az']: lim=p['fl']*float(p['az'])/100/n/.87
    if p['bmz']: lim=p['fl']*float(p['bmz'])/(7 if n==2 else 4)
    E=min(mx,lim); E=round(E,1)
    if mx>=36:
        z=min(E,100)
        for w,h in sorted([s for s in sizes if max(s)/min(s)<=1.5 or mx<75],key=lambda s:(abs(s[0]*s[1]-z)+ (200 if s[0]*s[1]>E+.5 else 0)+6*abs(max(s)/min(s)-1.15))):
            ok=None
            for cd in cand:
                m=test(cd,w,h)
                if m is None: continue
                js,is_=np.nonzero(m); rr=cd[6]; W=int(w/S); v=np.array([rr[j,i:i+W].min() for j,i in zip(js[::7],is_[::7])]) if len(js)>7 else np.array([rr[j,i:i+W].min() for j,i in zip(js,is_)])
                q=int(v.argmax()); jj=(js[::7] if len(js)>7 else js)[q]; ii=(is_[::7] if len(js)>7 else is_)[q]
                if ok is None or v[q]>ok[0]: ok=(int(v[q]),poly(cd,w,h,jj,ii))
            if ok: haus=ok[1]; hw,hh=w,h; break
    A=P.area; obb=A/P.minimum_rotated_rectangle.area; lw=float(p['lw'] or 9e9)
    gst=[g for g in (p['gw'] or [])]
    f=[];hin=[]
    li=lambda x,x0,y0,x1,y1:y0 if x<=x0 else y1 if x>=x1 else y0+(y1-y0)*(x-x0)/(x1-x0)
    s1=li(E,75,12,100,30) if E<100 else li(E,100,30,120,35); s2=li(B.area,90,3,250,20); s3=li(obb,.5,2,.95,15); fr=A-(haus.area if haus else 0)-60; s4=li(fr,200,0,400,10)
    s5=15 if lw<=1e6 else 13 if lw<=1.1e6 else 10 if lw<=1.25e6 else 6 if lw<=1.4e6 else 2 if lw<=1.7e6 else 0
    s6=5 if p['ub']=='Sofort baureif' else 1 if p['ub']=='Ueberbaut' else 3
    sc=s1+s2+s3+s4+s5+s6; grund=None
    if gst: sc=min(5,3); grund='Im Gebäuderegister steht auf der Parzelle bereits ein Wohnhaus ('+gst[0][0]+', '+{1001:'projektiert',1002:'bewilligt',1003:'im Bau',1004:'bestehend'}.get(gst[0][1],'erfasst')+')'
    elif p['gemein']: sc=2; grund='Gemeinsame Fläche mehrerer Nachbarparzellen, kaum separat verkäuflich'
    elif E<75:
        sc=max(1,min(9,round(1+8*E/75))); grund=('Grösstes mögliches Haus nur '+str(round(mx))+' m² pro Geschoss' if mx<75 else 'Ausnützung erlaubt nur ca. '+str(round(lim))+' m² pro Geschoss')+', nötig sind 75 m²'
    elif strant>.25: sc=min(sc,25); hin.append(f'{round(strant*100)} % der Fläche sind Strasse oder Weg')
    elif bef>.5: sc-=15; hin.append(f'{round(bef*100)} % der Fläche sind befestigt (evtl. Parkplatz eines Nachbarhauses)')
    if not bel: hin.append('Grenzabstände für diese Gemeinde oder Zone angenommen ('+f'{kl}/{gr} m), in der Bauordnung prüfen')
    if p['hi']: hin.append('Zusätzliche Vorschriften im ÖREB-Kataster: '+', '.join(p['hi'][:3]))
    if bau_linie: hin.append('Baulinie berücksichtigt')
    return dict(id=p['id'],nr=p['nr'],gem=p['gem'],zone=p['zone'],fl=p['fl'],score=max(1,min(100,round(sc))),e=E,mx=mx,lim=round(lim),bau=round(B.area),haus=haus.wkt if haus else None,hm=[hw,hh] if haus else None,bwkt=wkt.dumps(B,rounding_precision=2) if not B.is_empty else None,kl=kl,gr=gr,bel=bel,grund=grund,hin=hin,teile=[round(x) for x in(s1,s2,s3,s4,s5,s6)],lw=lw,obb=round(obb,2),frei=round(fr),strant=round(strant,2),bef=round(bef,2),street=len(st))
if __name__=='__main__':
    with Pool(2) as q: R=q.map(rechne,D,chunksize=8)
    gz=0
    for p,r in zip(D,R):
        if not r['bel'] and r['e']<75 and not p['gw'] and not p['gemein']:
            e=rechne(p,(4,max(4,min(r['gr'],7))))['e']
            if e>=75: gz+=1; r['grenz']=True; r['hin'].insert(0,f'Grenzfall: Mit kleineren Abständen (4/7 m) wären ca. {round(e)} m² pro Geschoss möglich')
    print('Grenzfaelle',gz)
    json.dump(R,open('res.json','w'))
    import collections
    print(len(R),'unter 10:',sum(r['score']<10 for r in R),'davon Haus<75',sum(1 for r in R if r['e']<75),'GWR',sum(1 for r in R if r['grund'] and 'Register' in r['grund'] or r['grund'] and 'register' in r['grund']))
    print(collections.Counter((r['score']//10)*10 for r in R))
    for r in R:
        if r['nr'] in('WE7783','HN12523','B3568','5547','7727','10349','B2913','B2912','A5224','B4866','C3563','375','WE5954','6400','3884'): print(r['nr'],r['score'],r['e'],r['mx'],r['lim'],r['bau'],r['hm'],r['teile'],r['grund'])
    for r in sorted(R,key=lambda r:-r['score'])[:20]: print(r['score'],r['nr'],r['gem'],r['zone'],r['fl'],r['e'],r['bau'],r['lw'],r['teile'],r['bel'])
