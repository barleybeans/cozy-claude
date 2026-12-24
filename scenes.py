"""Draws the mod's pixel-art scenes. Run: python3 scenes.py <folder>  (writes scenes.ts and previews)"""
import math, random, re, sys
W,H=640,400            # one unit is one pixel: about 2.5 points in a full window
VIEW=None              # a strip's window into the scene: x, y; None draws it whole
WINDOWS=dict(winter=(190,276),spring=(320,284),summer=(24,250),fall=(150,290),forest=(150,286),aquarium=(0,290),stars=(150,282),rain=(130,286))
SW,SH=320,96
LOOP=820               # how far sideways drifters travel before they repeat

def trace(cells):
    """The outline of a set of pixels, as path data."""
    nxt={}
    def e(a,b): nxt.setdefault(a,[]).append(b)
    for x,y in cells:
        if (x,y-1) not in cells: e((x,y),(x+1,y))
        if (x+1,y) not in cells: e((x+1,y),(x+1,y+1))
        if (x,y+1) not in cells: e((x+1,y+1),(x,y+1))
        if (x-1,y) not in cells: e((x,y+1),(x,y))
    out=[]
    for start in sorted(nxt,key=lambda p:(p[1],p[0])):
        while nxt.get(start):
            p=start; pts=[p]
            while True:
                q=nxt[p].pop(); 
                if not nxt[p]: del nxt[p]
                pts.append(q); p=q
                if p==start: break
            d='M%d %d'%start; run=0; ax=None
            for a,b in zip(pts,pts[1:]):
                dx,dy=b[0]-a[0],b[1]-a[1]; k='h' if dx else 'v'; v=dx or dy
                if ax==k and (run>0)==(v>0): run+=v
                else:
                    if ax: d+='%s%d'%(ax,run)
                    ax,run=k,v
            out.append(d+'z')
    return ''.join(out)

class Scene:
    def __init__(s,pal,seed): s.pal=dict(pal); s.out=[]; s.css=[]; s.r=random.Random(seed)
    def cls(s,c): return 'c%d'%list(s.pal).index(c)
    def rule(s,t):
        if t not in s.css: s.css.append(t)
    def wrap(s,body,cls,extra=''): return '<g%s%s>%s</g>'%(' class="%s"'%cls if cls else '',' '+extra if extra else '',body)
    def paths(s,cells):
        by={}
        for q,c in cells.items(): by.setdefault(c,set()).add(q)
        return ''.join('<path class="%s" d="%s"/>'%(s.cls(c),trace(by[c])) for c in s.pal if c in by)
    def draw(s,cells,cls='',extra=''):
        if VIEW:           # keep only what the strip can show, and what can move into it
            x0,y0=VIEW; m=90 if cls else 0; falls=cls[:1] in('d','n','u') and cls
            cells={(x,y):c for (x,y),c in cells.items() if x0-m<=x<x0+SW+m and (falls or y0-m<=y<y0+SH+m)}
        o=s.paths(cells); s.out.append(s.wrap(o,cls,extra) if cls or extra else o)
    def around(s,cls,extra=''): s.out[-1]=s.wrap(s.out[-1],cls,extra)
    def sky(s,light,dark,bottom,steps=9):
        """A dithered gradient: flat bands with dashed rows where two meet."""
        def mix(st,t):
            t*=len(st)-1; i=min(int(t),len(st)-2); f=t-i
            a,b=[[int(c[j:j+2],16) for j in(1,3,5)] for c in(st[i],st[i+1])]
            return '#'+''.join('%02x'%round(p+(q-p)*f) for p,q in zip(a,b))
        n0=len(s.pal); h=bottom/steps
        for i in range(steps): s.pal['sky%d'%i]=(mix(light,i/(steps-1)),mix(dark,i/(steps-1)))
        o=''
        for i in range(steps):
            y=round(i*h); y2=H if i==steps-1 else round((i+1)*h)
            o+='<path class="%s" d="M0 %dh%dv%dH0z"/>'%(s.cls('sky%d'%i),y,W,y2-y)
        for i in range(1,steps):
            y=round(i*h); k=s.cls('sky%d'%i).replace('c','k')
            for dy,dash,off in((-7,'1 7',0),(-5,'1 3',2),(-3,'1 1',0),(-2,'1 1',1),(-1,'3 1',1)):
                o+='<path class="%s" d="M0 %.1fh%d" stroke-dasharray="%s" stroke-dashoffset="%d"/>'%(k,y+dy+.5,W,dash,off)
        s.out.append(o); s.nsky=steps
    def ground(s,k,base,amps,edge=None,edgeh=2,rough=0):
        hs=[]
        for x in range(W):
            y=base+sum(a*math.sin(x*f+p) for a,f,p in amps)+(s.r.random()*rough if rough else 0); hs.append(int(round(y)))
        c={}
        for x in range(W):
            for y in range(hs[x],H): c[x,y]=edge if edge and y<hs[x]+edgeh else k
        s.draw(c); return hs
    def strip(s):
        x,y=VIEW; v=s.svg(); head,body=v.split('</style>',1)
        head=head.replace('viewBox="0 0 %d %d" preserveAspectRatio="xMidYMax slice"'%(W,H),'viewBox="%d %d %d %d" width="%d" height="%d"'%(x,y,SW,SH,SW*2,SH*2)).replace('<style>','<style>:root{color-scheme:light dark}',1)
        used=set(re.findall(r'class="(\w+)"',body)); head=re.sub(r'\.([ck]\d+)\{[^}]*\}',lambda m:m[0] if m[1] in used else '',head)
        return head+'</style>'+body
    def svg(s):
        pal=''.join('.c%d{fill:light-dark(%s,%s)}'%(i,*v) for i,v in enumerate(s.pal.values()))
        pal+=''.join('.k%d{stroke:light-dark(%s,%s)}'%(i,*v) for i,(n,v) in enumerate(s.pal.items()) if n.startswith('sky'))
        return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges"><style>'%(W,H)+pal+''.join(s.css)+'</style>'+''.join(s.out)+'</svg>')
    def two(s,a,b,sec,delay=0):
        n='f%d'%int(sec*10)
        s.rule('@keyframes fa{0%,49.9%{opacity:1}50%,to{opacity:0}}@keyframes fb{0%,49.9%{opacity:0}50%,to{opacity:1}}')
        s.rule('.%sa{animation:fa %ss infinite}.%sb{animation:fb %ss infinite}'%(n,sec,n,sec))
        d=';animation-delay:-%.1fs'%delay
        s.draw(a,n+'a','style="opacity:1%s"'%d); s.draw(b,n+'b','style="opacity:0%s"'%d)
    def fall(s,cells,sec,sway,swsec,i,op=1):
        s.rule('@keyframes down{from{transform:translateY(0)}to{transform:translateY(%dpx)}}'%H)
        s.rule('@keyframes w%d{from{transform:translateX(-%dpx)}to{transform:translateX(%dpx)}}.w%d{animation:w%d %ss ease-in-out infinite alternate}.d%d{animation:down %ss linear infinite}'%(i,sway,sway,i,i,swsec,i,sec))
        c={}
        for (x,y),v in cells.items(): c[x,y%H]=v; c[x,y%H-H]=v
        s.draw(c,'d%d'%i,'opacity="%s"'%op if op!=1 else ''); s.around('w%d'%i)
    def drift(s,cells,sec,i,left=False,bob=0):
        s.rule('@keyframes r%d{to{transform:translateX(%dpx)}}.r%d{animation:r%d %ss linear infinite}'%(i,-LOOP if left else LOOP,i,i,sec))
        o=s.paths(cells); s.rule  # drawn once more a loop away, so nothing pops in
        s.out.append(s.wrap(o+s.wrap(o,'','transform="translate(%d)"'%(LOOP if left else -LOOP)),'r%d'%i))
        if bob:
            s.rule('@keyframes b%d{from{transform:translateY(-%dpx)}to{transform:translateY(%dpx)}}.b%d{animation:b%d %ss ease-in-out infinite alternate}'%(i,bob,bob,i,i,3+i%3)); s.around('b%d'%i)

def put(c,art,x,y,key,flip=False):
    rows=art.strip('\n').split('\n'); w=max(map(len,rows))
    for j,row in enumerate(rows):
        row=row.ljust(w,'.')
        for i,ch in enumerate(row[::-1] if flip else row):
            if ch in key: c[x+i,y+j]=key[ch]
def disc(c,cx,cy,r,k,only=None):
    R=int(math.ceil(r))
    for y in range(-R,R+1):
        for x in range(-R,R+1):
            if x*x+y*y<=r*r and (only is None or only(cx+x,cy+y)): c[int(cx+x),int(cy+y)]=k
def rect(c,x,y,w,h,k):
    for i in range(w):
        for j in range(h): c[x+i,y+j]=k

def cloud(c,x,y,w,rng,ks=('cloud','shade','lit')):
    """Puffs on a flat base: white, shaded below, brighter above."""
    n=max(3,w//13); puffs=[]
    for i in range(n):
        t=i/(n-1); r=w*.09+w*.13*math.sin(math.pi*t)*rng.uniform(.75,1.15); puffs.append((x+r+t*(w-2*r),r))
    b={}
    for px,r in puffs: disc(b,px,y-r*.55,r,1,lambda a,q:q<=y)
    rect(b,x+4,y-3,w-8,4,1)
    lo={}
    for px,r in puffs: disc(lo,px-1,y-r*.55-3,r,1)
    hi={}
    for px,r in puffs: disc(hi,px-r*.25,y-r*.95,r*.42,1)
    for q in b: c[q]=ks[2] if q in hi else ks[0] if q in lo and q[1]<y-2 else ks[1]

def pine(c,x,foot,h,ks,rng,snow=None,trunk='trunk'):
    """Tiers of drooping boughs, lit from the left."""
    rect(c,x-1,foot-4,3,6,trunk)
    tiers=max(4,h//9); top=foot-h; wide=h*.27
    for t in range(tiers):
        y0=top+int(t*(h-5)/tiers); th=int((h-5)/tiers*1.65); w1=3+wide*(t+1)/tiers
        for j in range(th):
            w=w1*(j+1)/th
            jag=(rng.random()*2 if j>th-3 else 0)
            for i in range(-int(w-jag),int(w-jag)+1):
                y=y0+j+(1 if abs(i)>w*.6 else 0)
                if y>foot-3: continue
                k=ks[0] if i<-w*.25 else ks[2] if i>w*.35 or j<2 and t else ks[1]
                if snow and (j<th*.42 and i<w*.55 or j<2): k=snow[0] if i<w*.15 else snow[1]
                c[x+i,y]=k

def canopy(c,cx,cy,R,ks,rng,n=16):
    pts=[(cx+R*.72*math.sqrt(rng.random())*math.cos(a),cy+R*.6*math.sqrt(rng.random())*math.sin(a)) for a in (rng.random()*6.28 for _ in range(n))]
    pts+=[(cx+R*.62*math.cos(a*6.28/9),cy+R*.5*math.sin(a*6.28/9)) for a in range(9)]
    disc(c,cx,cy,R*.72,ks[2])
    for px,py in sorted(pts,key=lambda p:p[1]):
        r=R*rng.uniform(.26,.38); low=py>cy+R*.2
        disc(c,px,py,r,ks[3]); disc(c,px-1,py-1,r-1,ks[2] if low else ks[1]); disc(c,px-r*.3,py-r*.35,r*.48,ks[1] if low else ks[0])
def tree(c,x,foot,h,R,ks,rng):
    for j in range(h+int(R*.6)):
        w=2+(2 if j<3 else 1 if j<7 else 0)*(1 if R>16 else 0)+(1 if R>24 else 0)
        for i in range(-w//2,w//2+1): c[x+i,foot-j]='trunk2' if i>=w//2 else 'trunk'
    for sgn in(-1,1):
        for j in range(int(R*.5)): c[x+sgn*(j//2+1),foot-h+2-j]='trunk'
    canopy(c,x,foot-h-int(R*.7),R,ks,rng)
def tufts(s,h,n,ks,lo=0,hi=20,tall=5):
    c={}
    for _ in range(n):
        x=s.r.randint(1,W-4); y=min(H-1,h[x]+s.r.randint(lo,hi)); k=s.r.choice(ks); t=s.r.randint(2,tall)
        for j in range(t): c[x,y-j]=k
        for j in range(t-1): c[x+2,y-j]=k
        c[x-1,y-t+1]=k
    s.draw(c)

CAP={'mount':0}
def mountains(s,ks,peaks,base,snowline):
    c={}
    for px,py,sl in peaks:
        rag=[s.r.uniform(-1,1) for _ in range(400)]
        for y in range(py,base):
            w=(y-py)*sl; j=rag[y%400]*2
            for x in range(int(px-w+j),int(px+w+j)+1):
                if 0<=x<W:
                    ridge=px+math.sin(y*.16)*4+(y-py)*.12
                    lit=x<ridge
                    cap=y-py<snowline+5*math.sin(x*.55)+3*math.sin(x*.23)
                    c[x,y]=(ks[2] if lit else ks[3]) if cap else ks[0] if lit else ks[1]
    s.draw(c)

def winter():
    s=Scene(dict(m1=('#a5bdd8','#2b3c5c'),m2=('#8fa9c8','#223150'),mc=('#f4f9ff','#8ba0c4'),md=('#d3e1f1','#61769d'),far=('#c3d6ea','#2c3f61'),mid=('#dbe7f4','#3f5478'),midl=('#eaf2fa','#4e658c'),near=('#f1f6fc','#6f86ac'),nearl=('#ffffff','#8da3c6'),dent=('#dfe9f5','#60769b'),
      p0=('#6fa08f','#2b5450'),p1=('#4f8478','#1f423f'),p2=('#3c6a62','#163231'),sn=('#ffffff','#b4c6e2'),ss=('#d5e3f2','#8499bd'),trunk=('#6d5442','#2a211d'),
      log=('#9a6a48','#5a4033'),logd=('#7d5439','#443027'),win=('#ffd978','#ffd26a'),winf=('#6b4731','#3a2a22'),smoke=('#eef3f9','#53688c'),coal=('#3b4048','#1a1f28'),nose=('#ef8b3a','#e28a42'),scarf=('#d9534a','#b84c48'),scarfd=('#b8403a','#93393a'),flake=('#ffffff','#f1f6ff')),3)
    s.sky(['#93b9df','#b4d0eb','#dbe8f5'],['#0b1322','#15233b','#24385a'],290)
    mountains(s,('m1','m2','mc','md'),[(70,196,1.15),(545,184,1.1),(250,214,1.3),(380,226,1.35),(470,216,1.0)],310,18)
    s.ground('far',292,[(9,.013,1),(4,.034,0)],rough=1)
    c={}
    for x in range(8,W,13):
        if s.r.random()<.75: pine(c,x+s.r.randint(-4,4),302+s.r.randint(-3,4),s.r.randint(14,24),('p1','p1','p2'),s.r,('sn','ss'))
    s.draw(c)
    h=s.ground('mid',318,[(9,.012,3),(3,.05,1)],'midl',3)
    c={}
    # a cabin with its lamp lit
    x,y=438,h[438]-22
    rect(c,x,y,46,26,'log')
    for j in range(3,26,4): rect(c,x,y+j,46,1,'logd')
    for j in range(17):
        rect(c,x-5+j,y-j,56-2*j,1,'sn' if j>0 else 'ss')
    rect(c,x+35,y-20,6,14,'logd'); rect(c,x+34,y-22,8,3,'sn')
    rect(c,x+6,y+7,12,11,'winf'); rect(c,x+7,y+8,10,9,'win'); rect(c,x+12,y+8,1,9,'winf'); rect(c,x+7,y+12,10,1,'winf')
    rect(c,x+27,y+7,11,19,'winf'); rect(c,x+28,y+8,9,18,'logd'); c[x+35,y+17]='win'
    s.draw(c)
    a,b={},{}
    for f,o in((a,0),(b,3)):
        for i,(dx,dy,r) in enumerate([(38,-27,2),(41,-34,3),(39,-43,4),(44,-54,5)]): disc(f,x+dx+(o if i%2 else -o//2),y+dy-o,r,'smoke')
    s.two(a,b,3.6)
    c={}
    for px,ph in [(20,66),(52,84),(88,60),(118,72),(158,50),(398,46),(505,58),(538,80),(574,64),(606,88),(632,60)]: pine(c,px,h[px]+5,ph,('p0','p1','p2'),s.r,('sn','ss'))
    s.draw(c)
    h=s.ground('near',358,[(8,.011,.5),(3,.041,2)],'nearl',4)
    c={}
    for _ in range(90):
        px=s.r.randint(0,W-14); py=h[px]+s.r.randint(7,38)
        for i in range(s.r.randint(3,11)): c[px+i,py]='dent'
    # snowman
    x=232;y=h[x]+6
    disc(c,x,y-9,10,'ss'); disc(c,x-1,y-10,9,'sn'); disc(c,x,y-24,7.4,'ss'); disc(c,x-1,y-25,6.6,'sn'); disc(c,x,y-36,5.4,'ss'); disc(c,x-1,y-36,4.8,'sn')
    for q in((x-2,y-37),(x+2,y-37),(x,y-26),(x,y-22),(x,y-12)): c[q]='coal'
    rect(c,x,y-35,5,1,'nose'); rect(c,x-5,y-32,11,2,'scarf'); rect(c,x+3,y-30,3,7,'scarfd'); rect(c,x-6,y-41,13,1,'coal'); rect(c,x-4,y-47,9,6,'coal'); rect(c,x-4,y-43,9,1,'scarf')
    for i in range(9): c[x-8-i,y-27-i//2]='log'; c[x+8+i,y-27-i//2]='log'
    s.draw(c)
    ST=["..f..\n.f.f.\nf.f.f\n.f.f.\n..f..","...f...\n.f.f.f.\n..fff..\nfffffff\n..fff..\n.f.f.f.\n...f...",".f.\nfff\n.f."]
    for i,(n,sec,sw,ss,op) in enumerate([(120,64,8,11,.7),(80,46,12,9,.9),(30,33,16,8,1)]):
        c={}
        for _ in range(n):
            x,y=s.r.randint(-8,W+4),s.r.randint(0,H-1)
            if i==0: c[x,y]='flake'
            elif i==1: put(c,s.r.choice(['ff\nff',ST[2],'ff\nff']),x,y,{'f':'flake'})
            else: put(c,s.r.choice(ST),x,y,{'f':'flake'})
        s.fall(c,sec,sw,ss,i,op); s.around('wx')   # wx: weather, which live weather swaps out
    return s

DAISY="""
...pp.pp...
..pppdppp..
.ppdpppdpp.
.pppyyyppp.
..ddyYydd..
.pppyyyppp.
.ppdpppdpp.
..pppdppp..
...pp.pp...
"""
TULIP="""
.p..p..p.
.pp.p.pp.
.ppdpdpp.
.pppdppd.
.pppdppd.
..pppdd..
...pdd...
"""
BELL="""
...pp...
..pppd..
.pdppdd.
.ppppdd.
pppdpddd
p.pd.d.d
"""
STEM="""
....g....
....g....
.gg.g....
..ggg.gg.
...gggg..
....gg...
....g....
....g....
"""
FLY=("""
pp.....pp
pdp...pdp
pddp.pddp
.pddkddp.
..ddkdd..
.pdpkpdp.
.pp.k.pp.
""","""
...p.p...
...p.p...
..pdkdp..
..pdkdp..
..pdkdp..
...pkp...
....k....
""")
def clouds(s,spots,sec,i):
    c={}
    for x,y,w in spots: cloud(c,x,y,w,s.r)
    s.drift(c,sec,i)
def flower(a,b,x,foot,kind,k,big,s):
    art=(DAISY,TULIP,BELL)[kind]; rows=art.strip('\n').split('\n'); w=len(rows[0]); key={'p':k,'d':k+'d','y':'yel','Y':'yeld'}
    st=8+big*7
    for f,o in((a,0),(b,1)):
        for j in range(st):
            f[x+(o if j>st*.5 else 0),foot-j]='stem'; 
            if big: f[x+1+(o if j>st*.5 else 0),foot-j]='stemd'
        for sgn,at in((-1,3),(1,5)):
            for i in range(1,4+big): f[x+sgn*i+(1 if big and sgn>0 else 0),foot-at-i//2]='stem'; f[x+sgn*i,foot-at-i//2+1]='stemd'
        put(f,art,x-w//2+o,foot-st-len(rows)+2,key)
def spring():
    s=Scene(dict(cloud=('#f7fbff','#5a6e90'),shade=('#d5e5f2','#435675'),lit=('#ffffff','#7185a8'),h1=('#bfe0b4','#1f3d3f'),h1l=('#cfe9c2','#274a4a'),h2=('#9fd08d','#285144'),h2l=('#b3dd9e','#336150'),g=('#74b862','#2f6045'),gl=('#8ccb74','#3f7755'),gd=('#5fa351','#26503a'),
      trunk=('#8d6549','#4b372f'),trunk2=('#71503b','#38291f'),b0=('#ffe3ee','#eab4cb'),b1=('#fbc6da','#cf8fae'),b2=('#f2a5c3','#a9708d'),b3=('#dd86a9','#80546d'),
      pink=('#f58fb7','#e07fa6'),pinkd=('#dd6b98','#b85f85'),lil=('#b896ea','#9d80d2'),lild=('#9873d0','#7b62ab'),red=('#f0665f','#d05c56'),redd=('#cd4a48','#a34543'),white=('#fffdf6','#e6e4ee'),whited=('#e3e0ea','#b9b7c9'),org=('#f9a54a','#de9447'),orgd=('#e0852f','#b57434'),
      yel=('#fbd44f','#edc55a'),yeld=('#e3a93a','#c79a42'),stem=('#4c9447','#58996a'),stemd=('#3a7a3b','#437a54'),dark=('#4a3a3a','#17161c')),8)
    s.sky(['#8fcdf0','#b7e0f5','#e6f5f3'],['#0e1a2f','#182b46','#2b4660'],300)
    clouds(s,[(70,108,92),(400,86,118),(690,132,70)],190,1); clouds(s,[(220,156,56),(560,170,64)],280,2)
    s.ground('h1',296,[(14,.012,2),(5,.03,0)],'h1l',4); h=s.ground('h2',326,[(10,.014,0),(3,.045,1)],'h2l',3)
    c={}
    for x in(190,214,372,400,421): canopy(c,x,h[x]-3,8,('h2l','h2','g','gd'),s.r,6)
    tree(c,548,h[548]+8,38,40,('b0','b1','b2','b3'),s.r); tree(c,72,h[72]+8,30,31,('b0','b1','b2','b3'),s.r); tree(c,470,h[470]+4,16,17,('b0','b1','b2','b3'),s.r)
    s.draw(c)
    h=s.ground('g',361,[(6,.015,1),(2,.05,0)],'gl',3); tufts(s,h,150,['gl','gd'],1,34,5)
    a,b={},{}; ks=['pink','lil','red','white','org']; xs=[]
    for x in list(range(8,170,13))+list(range(478,636,13))+[215,262,300,352,398,436]: xs.append(x+s.r.randint(-3,3))
    for n,x in enumerate(sorted(xs,key=lambda q:q*7%13)):
        side=x<165 or x>478; big=1 if side and n%2 else 0
        flower(a,b,x,min(H-2,h[x]+s.r.randint(8,30 if side else 16)),n%3,ks[n%5],big,s)
    s.two(a,b,2.6)
    for i,(x,y,k) in enumerate([(210,300,'org'),(430,286,'lil'),(330,322,'white')]):
        key={'p':k,'d':k+'d','k':'dark'}; a,b={},{}
        put(a,FLY[0],x,y,key); put(b,FLY[1],x,y,key); s.two(a,b,.8+i*.1)
        g=s.out.pop(); s.out[-1]=s.wrap(s.out[-1]+g,'m%d'%i)
        s.rule('@keyframes m%d{0%%{transform:translate(0,0)}25%%{transform:translate(%dpx,-22px)}50%%{transform:translate(%dpx,6px)}75%%{transform:translate(%dpx,-14px)}to{transform:translate(0,0)}}.m%d{animation:m%d %ds ease-in-out infinite}'%(i,40-i*30,90-i*70,50-i*20,i,i,19+i*4))
    P=["pp.\nppd\n.dd","p.\npd",".pp\nppd"]
    for i,(n,sec,sw,ss) in enumerate([(26,46,24,9),(18,34,34,7)]):
        c={}
        for _ in range(n): put(c,s.r.choice(P),s.r.randint(0,W),s.r.randint(0,H-1),{'p':'b1','d':'b2'})
        s.fall(c,sec,sw,ss,i+3)
    return s

def summer():
    s=Scene(dict(cloud=('#f8fcff','#566a90'),shade=('#d3e7f4','#405272'),lit=('#ffffff','#6d82a9'),halo=('#ffeeb0','#33436b'),ray=('#ffe07a','#3d4f7c'),sun=('#ffcf45','#e9ddb8'),sunl=('#ffe07c','#f7efd3'),sund=('#f9b934','#cfc199'),
      sea0=('#6cc3df','#1f4c6f'),sea1=('#4fb1d6','#1a4364'),sea2=('#3a9dc9','#163a58'),sea3=('#2f8dbb','#12314c'),glint=('#c5ecf6','#6f9ec2'),gold=('#fff0b8','#c9c3a4'),foam=('#f6fdff','#a5c0d4'),foamd=('#cfeaf3','#7596b0'),wet=('#dfc086','#54493f'),sand=('#f4dda8','#71624f'),sandl=('#fbeac0','#81715c'),sandd=('#e4c78b','#5d5042'),
      isle=('#8fc7a8','#28505a'),isled=('#74b093','#20434d'),hull=('#a65a3e','#5b3a33'),sail=('#fffdf5','#b9bfd0'),saild=('#e0e4e8','#8f98b0'),trunk=('#b0845a','#57422f'),trunkd=('#8c6442','#3f2f23'),nut=('#6d4a30','#2e2119'),
      l0=('#7ccb6b','#3b7852'),l1=('#54ab58','#2a5f44'),l2=('#3b8b4b','#1c4736'),red=('#f0705f','#b9524c'),redd=('#d4564b','#92413f'),white=('#fffaf0','#c4bdb8'),whited=('#e8dfd2','#9a938f'),pole=('#c9b28c','#83745f'),star=('#f5914e','#bb7146'),shell=('#f7c6c0','#b08b8c')),5)
    s.sky(['#79c6f0','#a8dbf5','#e2f3f0'],['#0f1935','#1b2a4d','#374a74'],262)
    c={}
    for y in range(-56,57):
        for x in range(-56,57):
            d=math.hypot(x,y)
            if 36<d<=43 and (x+y)%2==0 or 43<d<=50 and x%2==0 and y%2==0 or 50<d<=56 and x%4==0 and y%4==0: c[512+x,142+y]='halo'
    s.draw(c)
    a,b={},{}
    for f,o in((a,0),(b,math.pi/12)):
        for t in range(12):
            an=t*math.pi/6+o; L=60 if t%2 else 54
            for r in range(40,L):
                for w in(0,1): f[round(512+r*math.cos(an)-w*math.sin(an)),round(142+r*math.sin(an)+w*math.cos(an))]='ray'
    s.two(a,b,3.2)
    c={}; disc(c,512,142,32.5,'sund'); disc(c,511,141,31,'sun'); disc(c,505,134,20,'sunl'); s.draw(c)
    clouds(s,[(40,112,104),(340,100,84),(660,138,96)],210,1); clouds(s,[(180,164,60),(560,186,70)],300,2)
    c={}
    for i in range(110):
        t=i/110; hh=int(13*math.sin(math.pi*t)+5*math.sin(t*14)*math.sin(math.pi*t))
        for j in range(hh): c[196+i,249-j]='isle' if j>hh*.5 else 'isled'
    s.draw(c)
    c={}
    for y,y2,k in((249,262,'sea0'),(262,282,'sea1'),(282,308,'sea2'),(308,356,'sea3')): rect(c,0,y,W,y2-y,k)
    s.draw(c)
    a,b={},{}
    for n in range(150):
        y=s.r.randint(252,334); l=int(2+(y-250)*.13*s.r.uniform(.5,1.3)); x=s.r.randint(0,W-l); f=a if n%2 else b
        for i in range(l): f[x+i,y]='glint'
        if l>7:
            for i in range(2,l-2): f[x+i,y+1]='glint' if i%2 else 'sea1'
    for n in range(64):
        y=s.r.randint(251,326); l=s.r.randint(3,10); x=512+s.r.randint(-6-(y-250)//4,6+(y-250)//4)-l//2
        for i in range(l): (a if n%2 else b)[x+i,y]='gold'
    s.two(a,b,2.8)
    c={}; x,y=330,256
    for j in range(5): rect(c,x+j,y+j,34-2*j,1,'hull')
    rect(c,x+16,y-31,1,31,'nut')
    for j in range(28):
        rect(c,x+18,y-30+j,1+j*13//28,1,'sail'); rect(c,x+15-j*9//28,y-28+j if j<27 else y-2,1+j*9//28,1,'saild')
    s.draw(c,'boat'); s.rule('@keyframes boat{from{transform:translate(-60px,-1px)}to{transform:translate(70px,2px)}}.boat{animation:boat 48s ease-in-out infinite alternate}')
    h=[int(346+6*math.sin(x*.018)+3*math.sin(x*.06)) for x in range(W)]
    s.draw({(x,y):'wet' if y<h[x]+8 else 'sand' for x in range(W) for y in range(h[x],H)})
    c={}
    for x in range(-4,W+4):
        y=int(341+6*math.sin(x*.018)+3*math.sin(x*.06)+1.5*math.sin(x*.21))
        for j in range(5): c[x,y+j]='foam' if j in(1,2) or (x*7)%5<2 else 'foamd'
        if x%9<4: c[x,y-5]='foamd'
    s.rule('@keyframes tide{from{transform:translateY(-5px)}to{transform:translateY(8px)}}.tide{animation:tide 5s ease-in-out infinite alternate}'); s.draw(c,'tide')
    c={}
    for _ in range(190):
        x,y=s.r.randint(0,W-3),s.r.randint(360,H-1); k=s.r.choice(['sandd','sandl'])
        for i in range(s.r.randint(1,3)): c[x+i,y]=k
    # palm
    def tx(j): return 62+int(26*math.sin(j*.0125))
    for j in range(138):
        w=9-j*4//138; x=tx(j)
        for i in range(w): c[x+i,378-j]='trunkd' if i>=w-2 or j%7==0 else 'trunk'
    cx,cy=tx(138)+3,240
    for an,L in((3.5,60),(-.35,62),(-.8,46),(3.95,48),(2.95,52),(.2,54),(-1.45,30),(2.4,34),(.75,36)):
        for r in range(L):
            x=cx+r*math.cos(an); y=cy+r*math.sin(an)*.75+(r*r)/115; sp=1+int(9*math.sin(math.pi*min(1,(r+5)/(L+5))))
            for q in range(sp):
                if (r+q)%4==3 and q>2: continue
                c[round(x),round(y)+q]='l0' if q<1 else 'l1' if q<sp*.55 else 'l2'
    for x,y in((cx-5,cy+4),(cx+3,cy+6),(cx-1,cy+9)): disc(c,x,y,3.2,'nut'); c[x-1,y-1]='trunk'
    # umbrella, towel, ball, starfish, shell
    ux,uy=548,304
    for j in range(76): rect(c,ux,uy+j,2,1,'pole')
    for y in range(26):
        w=int(math.sqrt(1-((25-y)/26)**2)*50)
        for x in range(-w,w+1):
            seg=int((x/(w+.1)+1)*3.5); k=('red','white')[seg%2]; c[ux+x,uy-8+y]=k+('d' if x>w*.45 else '')
    for x in range(-50,51):
        if (x+50)%14 not in(0,1,13): c[ux+x,uy+18]='redd' if int((x/50.1+1)*3.5)%2==0 else 'whited'
    for j in range(9):
        for i in range(60): c[566+i+j,376+j]='white' if (i//6)%2 else 'red'
    for x,y in((468,374),): disc(c,x,y,7.5,'redd'); disc(c,x-1,y-1,6.5,'white'); rect(c,x-2,y-7,3,13,'red'); rect(c,x-7,y-2,13,2,'glint')
    put(c,"...s...\n...s...\nsssssss\n.sssss.\n..sss..\n.ss.ss.\n.s...s.",246,377,{'s':'star'}); put(c,"..ss..\n.swsw.\nswswsw\nsswsws\n.ssss.",330,384,{'s':'shell','w':'white'}); put(c,"..ss..\n.swsw.\nswswsw\n.ssss.",140,386,{'s':'shell','w':'white'})
    s.draw(c); return s

MAPLE="""
....l....
.l.lll.l.
.lllllll.
lllldllll
.lldldll.
..lldll..
.ll.d.ll.
....d....
....d....
"""
OAK="""
.....ll
...llll
..lldl.
.lldll.
lldll..
ldll...
d......
"""
SMALL="""
.ll.
lldl
.dl.
d...
"""
PUMP="""
......gg......
.....gg.......
..oooodoooo...
.oollodoolood.
oolloodooloodd
oollodoodoloodd
oolloodooloodd
.ooloodoolodd.
..oooodooodd..
"""
def fall():
    s=Scene(dict(cloud=('#fff6e8','#5f4d62'),shade=('#efd9bd','#483a50'),lit=('#fffdf7','#77637a'),m1=('#dcb48a','#3b2f43'),m2=('#cfa37a','#332839'),h1=('#dda565','#49363f'),h1l=('#e9b878','#573f47'),h2=('#c98a4c','#59403a'),h2l=('#dba05e','#6a4c42'),g=('#b0743c','#5c4333'),gl=('#c78a4a','#745440'),gd=('#965f30','#483428'),
      trunk=('#7a543c','#33261f'),trunk2=('#5e3f2d','#241a16'),o0=('#ffc268','#e0a154'),o1=('#f39c3c','#c17c34'),o2=('#db7b2a','#965b28'),o3=('#b85f22','#6d4222'),r0=('#f4907a','#cf7460'),r1=('#e0614f','#aa4d42'),r2=('#c2473e','#7f3b36'),r3=('#9c3533','#5b2d2c'),y0=('#ffe389','#e3c468'),y1=('#f6ca4c','#bd9640'),y2=('#e0a932','#8f7032'),y3=('#bb8527','#665028'),
      stem=('#6f8a45','#5d7040'),fence=('#9b7353','#54403a'),fenced=('#7f5b41','#40302c')),11)
    s.sky(['#f0c08a','#f8d8ae','#fdeed6'],['#17152a','#2a2238','#4a3546'],300)
    clouds(s,[(90,118,96),(470,96,110),(720,150,60)],240,1)
    mountains(s,('m1','m2','m1','m2'),[(150,220,1.7),(420,208,1.8),(590,230,1.5)],310,0)
    s.ground('h1',294,[(12,.013,.4),(4,.035,2)],'h1l',3,1); 
    fam={'o':('o0','o1','o2','o3'),'r':('r0','r1','r2','r3'),'y':('y0','y1','y2','y3')}
    c={}
    for x in range(6,W,15): canopy(c,x+s.r.randint(-5,5),297+s.r.randint(-4,5),s.r.randint(6,10),fam[s.r.choice('ory')][1:]+('trunk2',),s.r,5)
    s.draw(c)
    h=s.ground('h2',324,[(10,.014,2),(3,.05,0)],'h2l',3); c={}
    for x,hh,R,k in((178,20,19,'r'),(250,16,15,'o'),(385,16,15,'y'),(452,20,19,'o'),(120,34,30,'y'),(505,34,30,'r'),(40,52,44,'o'),(590,52,44,'y')): tree(c,x,h[x]+(12 if R>40 else 6),hh,R,fam[k],s.r)
    s.draw(c)
    h=s.ground('g',362,[(6,.015,1),(2,.05,0)],'gl',3); tufts(s,h,60,['gl','gd'],2,34,4)
    c={}
    for x in range(196,440,22):
        y=h[x]-14; rect(c,x,y,4,20,'fence'); rect(c,x+3,y,1,20,'fenced'); c.pop((x,y),0)
        for q in(4,11):
            for i in range(22): 
                if x<418: c[x+i+2,y+q]='fence'; c[x+i+2,y+q+1]='fenced'
    for n in range(140):
        x=s.r.randint(0,W-5); y=min(H-2,h[x]+s.r.randint(1,36)); f=s.r.choice('ory'); put(c,s.r.choice(['ll\n.d','lld','.l\nld','ll']),x,y,{'l':f+s.r.choice('012'),'d':f+'3'})
    for x,y in((150,374),(168,379),(470,376)): put(c,PUMP,x,y,{'g':'stem','o':'o1','l':'o0','d':'o2'})
    s.draw(c)
    for i,(n,sec,sw,ss) in enumerate([(20,44,22,8),(16,33,32,6.5),(12,26,20,5)]):
        c={}
        for _ in range(n):
            f=s.r.choice('ory'); put(c,s.r.choice([MAPLE,OAK] if i else [SMALL,OAK]),s.r.randint(0,W),s.r.randint(0,H-1),{'l':f+s.r.choice('01'),'d':f+'3'},s.r.random()<.5)
        s.fall(c,sec,sw,ss,i+3)
    return s

SHROOM="""
...rrrr...
.rrwrrrrr.
rrwwrrrwrd
rrrrrwrrdd
.rrrrrrdd.
...sssS...
...ssS....
...sssS...
"""
def forest():
    s=Scene(dict(t1=('#c3dcc3','#1b3a37'),t2=('#a3c8a7','#183330'),t3=('#83b28d','#142c29'),a0=('#7fb886','#2d5a48'),a1=('#639f70','#21473a'),a2=('#4c855b','#19382f'),b0=('#5f9c6a','#22483a'),b1=('#477f55','#193729'),b2=('#366845','#122a21'),trunk=('#6f5745','#1d1814'),trunk2=('#56412f','#14100d'),bark=('#8a6e57','#2c251f'),
      beam=('#f6fbe4','#25504a'),g=('#5c9a5b','#1b3d2c'),gl=('#78b46c','#2a573d'),gd=('#47804a','#143021'),fern=('#86c274','#34694a'),fernd=('#64a35c','#26523a'),r=('#e4604f','#c0584b'),rd=('#bd4539','#8f403a'),w=('#fff7ea','#ecdccb'),wd=('#dccfbd','#a8998a'),path=('#d8c69a','#3a3a30'),pathd=('#c2ae80','#2e2f27'),fly=('#ffdf70','#fff0a0'),flyd=('#f2b936','#c9b35c')),21)
    s.sky(['#c9e6d3','#dff0d9','#f3f8e2'],['#081415','#0e2121','#1b3a36'],300)
    for k,base,lo,hi,step in(('t1',262,46,84,17),('t2',290,60,104,23),('t3',314,66,112,31)):
        h=s.ground(k,base,[(6,.02,base)]); c={}
        for x in range(-4,W+10,step): xx=min(max(x+s.r.randint(-4,4),0),W-1); pine(c,xx,h[xx]+4,s.r.randint(lo,hi),(k,k,k),s.r,None,k)
        s.draw(c)
    c={}
    for x0,w in((170,26),(290,16),(380,34),(500,18)):
        for y in range(0,330,1):
            if y%2:
                for i in range(0,w+y//14): c[x0+i-y//2,y]='beam'
    s.rule('@keyframes beam{from{opacity:.12}to{opacity:.38}}.beam{opacity:.25;animation:beam 8s ease-in-out infinite alternate}')
    body=''.join('<path class="%s" d="M%d 0h%dl-150 330h-%dz"/>'%(s.cls('beam'),x0,w,w+22) for x0,w in((170,26),(290,16),(400,34),(520,18))); s.out.append(s.wrap(body,'beam'))
    h=s.ground('gd',330,[(6,.018,1),(2,.05,0)],'g',3); c={}
    for x,hh in((138,104),(182,84),(470,92),(508,112),(228,58),(428,62)): pine(c,x,h[x]+5,hh,('a0','a1','a2'),s.r)
    s.draw(c)
    h=s.ground('g',356,[(6,.015,1),(2,.05,2)],'gl',3)
    c={}
    for y in range(352,H):
        t=(y-352)/48; x0=int(318+26*math.sin(t*3)-8-t*34); w=int(12+t*66)
        for x in range(x0,x0+w):
            if y>=h[x]: c[x,y]='pathd' if x<x0+2 or x>x0+w-3 or (x*7+y*13)%53==0 else 'path'
    s.draw(c); tufts(s,h,60,['gl','gd'],3,36,6)
    # big near trunks frame the sides
    c={}
    for x,w,ph in((14,30,0),(74,17,1),(600,32,2),(556,16,3)):
        for y in range(0,378):
            fl=int(max(0,(y-352))**1.35*.35); sh=int(2*math.sin(y*.03+ph))
            for i in range(-fl,w+fl): c[x+i+sh,y]='trunk2' if i>w*.68 else 'trunk'
        for n in range(int(w*1.1)):
            bx=x+s.r.randint(2,w-4); by=s.r.randint(0,350)
            for j in range(s.r.randint(6,22)): c[bx+int(2*math.sin((by+j)*.03+ph)),by+j]='bark' if bx<x+w*.6 else 'trunk'
    for cx,cy,R in((0,26,58),(70,8,50),(130,-6,38),(640,24,60),(574,6,52),(510,-8,36)): canopy(c,cx,cy,R,('b0','b0','b1','b2'),s.r,12)
    s.draw(c)
    c={}
    for x in list(range(4,150,24))+list(range(486,640,24))+[200,232,430,456]:
        y=min(H-1,h[x]+s.r.randint(8,28)); L=s.r.randint(9,16)
        for an in(-2.7,-2.2,-1.57,-.95,-.45):
            for q in range(L):
                px=x+q*math.cos(an); py=y+q*math.sin(an)+q*q/(L*2.2); c[round(px),round(py)]='fern'
                if q%2 and q<L-2: c[round(px),round(py)+1]='fernd'; c[round(px)+(1 if an>-1.5 else -1),round(py)+2]='fernd'
    for x in(108,166,244,408,476,528): put(c,SHROOM,x,h[x]+s.r.randint(6,22),{'r':'r','d':'rd','w':'w','s':'w','S':'wd'})
    s.draw(c)
    s.rule('@keyframes glow{0%,to{opacity:.1}50%{opacity:1}}'+''.join('@keyframes g%d{from{transform:translate(0,0)}to{transform:translate(%dpx,%dpx)}}'%(i,dx,dy) for i,(dx,dy) in enumerate([(28,-20),(-24,-16),(20,18),(-32,12)])))
    for i in range(24):
        x,y=s.r.randint(100,W-100),s.r.randint(170,370)
        s.rule('.y%d{opacity:.9;animation:glow %ss ease-in-out -%ss infinite,g%d %ss ease-in-out infinite alternate}'%(i,3+i%4,i%5,i%4,9+i%6))
        c={}; put(c,'.d.\ndfd\n.d.' if i%3 else '.dd.\ndffd\ndffd\n.dd.',x,y,{'f':'fly','d':'flyd'}); s.draw(c,'y%d'%i)
    return s

CLOWN="""
.............dddd...........
..........dddooood..........
........ooooooooooooo.......
.oo...ooowwoooowwooooo......
.ooo.oooowwkooowwkooooooo...
.doooooookwwoookwwoooooooo..
..dooooookwwoookwwooookwooo.
...ooooookwwoookwwooookkooo.
..doooooookwwoookwwooooooo..
.dooo.oookwwoookwwoooooodd..
.doo...ddkwwoookwwoooodd....
.......ddddddddddddddd......
..........dood....dd........
...........dd...............
"""
TANG="""
......dddddd......
y...bbbbbbbbbb....
yy.bbkkkkkkbbbbb..
yyykkbbbbbkkbbkbb.
yyykkkbbbbbkbbbbbb
yyykkbbbbbkkbbbbb.
yy.bbkkkkkkbbbbd..
y...dbbbbbbbbd....
......dddddd......
"""
ANGEL="""
.......p....
......pp....
.....ppd....
....ppppp...
d..pdppdpp..
dd.pdppdpkp.
.dppdppdpppp
dd.pdppdppp.
d..pdppdpp..
....ppppd...
.....ppd....
......pp....
.......p....
"""
def aquarium():
    s=Scene(dict(beam=('#e2f7fa','#2a6a92'),r1=('#8db7c8','#23465e'),r2=('#6f9db2','#1a374c'),r3=('#54849b','#12293b'),sand=('#eed9a8','#57524f'),sandl=('#f8e8c0','#68625c'),sandd=('#d9be86','#443f40'),k0=('#79cf98','#338066'),k1=('#4fae7d','#256451'),k2=('#378a64','#1a4c3f'),
      c0=('#ffb7ae','#d18088'),c1=('#f28e88','#b0626d'),c2=('#d36b6d','#864a57'),v0=('#cba4ea','#9778b8'),v1=('#a67fd0','#765b98'),v2=('#855fb0','#574374'),o=('#f98f3c','#ea8538'),od=('#d96c25','#b56028'),w=('#fffaf2','#efe6de'),k=('#2a2f3f','#0b111d'),b=('#3f7ce0','#4a86e6'),bd=('#2d5fb8','#345fa8'),y=('#ffd447','#efc048'),yd=('#e6ad2e','#bd9238'),p=('#f7e08a','#e5cd7c'),pd=('#6b5a46','#3e3631'),
      bub=('#eefcff','#8ec6e0'),bubd=('#c4ecf5','#4f86a6'),star=('#f2824e','#c26a47')),14)
    s.sky(['#b9ebf3','#7fcce2','#4fa9cb'],['#114064','#0b2a47','#061829'],352,10)
    body=''.join('<path class="%s" d="M%d 0h%dl-90 260h-%dz"/>'%(s.cls('beam'),x0,w,w+16) for x0,w in((96,30),(214,16),(360,36),(500,20),(610,28)))
    s.rule('@keyframes beam{from{opacity:.12}to{opacity:.4}}.beam{opacity:.28;animation:beam 7s ease-in-out infinite alternate}'); s.out.append(s.wrap(body,'beam'))
    c={}
    for cx,cy,r in((-4,372,56),(52,378,40),(98,380,24),(560,378,36),(604,376,52),(648,372,62)):
        for y in range(-r,8):
            for x in range(-r-6,r+7):
                n=3*math.sin((cx+x)*.35)+2*math.sin((cy+y)*.5+x*.2)
                if x*x*.8+y*y<=r*r+n*r*.3: c[cx+x,cy+y]='r1' if x*.5+y<-r*.62+n else 'r2' if x*.6+y<-r*.1+n else 'r3'
    for n in range(50):
        x,y=s.r.choice([s.r.randint(0,110),s.r.randint(530,W-1)]),s.r.randint(330,372)
        if (x,y) in c:
            for i in range(s.r.randint(2,5)): 
                if (x+i,y) in c: c[x+i,y]='r3'
    s.draw(c)
    h=s.ground('sand',360,[(6,.016,1),(2,.05,0)],'sandl',3)
    c={}
    for _ in range(200):
        x,y=s.r.randint(0,W-4),s.r.randint(368,H-1); k=s.r.choice(['sandd','sandd','sandl'])
        for i in range(s.r.randint(1,4)): c[x+i,y]=k
    def branch(x,y,an,L,d,ks):
        for q in range(int(L)):
            for w in range(-(d+1)//2,(d+2)//2+1): c[round(x+q*math.cos(an)+w),round(y+q*math.sin(an))]=ks[0] if w<0 else ks[1] if w<=d//2 else ks[2]
        x+=L*math.cos(an); y+=L*math.sin(an)
        if d>0:
            for t in(-.5,.45): branch(x,y,an+t+s.r.uniform(-.12,.12),L*.76,d-1,ks)
        else: disc(c,x,y,1.8,ks[0])
    branch(152,h[152]+4,-1.57,17,3,('c0','c1','c2')); branch(478,h[478]+5,-1.57,19,3,('v0','v1','v2')); branch(196,h[196]+5,-1.5,11,2,('v0','v1','v2')); branch(444,h[444]+5,-1.6,11,2,('c0','c1','c2'))
    for cx,r,ks in((116,13,('c0','c1','c2')),(526,15,('c0','c1','c2'))):
        for y in range(-r,3):
            for x in range(-r-3,r+4):
                if x*x*.7+y*y<=r*r: c[cx+x,h[cx]+3+y]=ks[2] if (int(3*math.sin(y*.8))+x)%5==0 else ks[0] if y<-r*.5 else ks[1]
    put(c,"....s....\n....s....\n...sss...\nsssswssss\n.sswswss.\n..sssss..\n..ss.ss..\n.ss...ss.",300,376,{'s':'star','w':'w'})
    s.draw(c)
    a,b={},{}
    for n,(x,L) in enumerate([(12,124),(34,160),(66,96),(94,66),(226,46),(414,44),(548,76),(576,110),(606,168),(630,130)]):
        ks=('k0','k1','k2') if n%2 else ('k1','k2','k2')
        for f,ph in((a,0),(b,.9)):
            for j in range(L):
                xx=x+round(math.sin(j*.06+ph+n)*(2+j*.045)); y=min(h[min(max(x,0),W-1)]+3,H-1)-j
                f[xx,y]=ks[1]; f[xx+1,y]=ks[2]
                if j%11==5 and j<L-4:
                    sg=1 if (j//11)%2 else -1
                    for q in range(1,10):
                        for w in range(0,3 if 2<q<8 else 1): f[xx+sg*q+(1 if sg>0 else 0),y-q//2+w]=ks[0] if w==0 else ks[1]
    s.two(a,b,2.6)
    def fish(art,spots,key,sec,i,left,bob=5):
        c={}
        for x,y in spots: put(c,art,x,y,key,left)
        s.drift(c,sec,i,left,bob)
    fish(CLOWN,[(90,96),(470,206)],{'o':'o','d':'od','w':'w','k':'k'},74,1,False)
    fish(TANG,[(200,226),(228,244),(206,262),(610,72),(636,88)],{'b':'b','d':'bd','y':'y','k':'k'},56,2,True)
    fish(ANGEL,[(380,126),(404,142)],{'p':'p','d':'pd','k':'k'},96,3,False,7)
    fish(TANG,[(40,290),(300,60)],{'b':'v0','d':'v2','y':'y','k':'v1'},84,4,True)
    s.rule('@keyframes up{from{transform:translateY(0)}to{transform:translateY(-%dpx)}}'%H)
    B=["bb\nbb",".bb.\nbw.d\nb..d\n.dd.","..bbb..\n.b...d.\nb.w...d\nb.....d\nb.....d\n.d...d.\n..ddd.."]
    for i,(n,sec) in enumerate([(26,27),(14,20)]):
        c={}
        for _ in range(n):
            x,y=s.r.choice([38,150,214,424,480,600])+s.r.randint(-10,10),s.r.randint(0,H-1); t={}
            put(t,s.r.choice(B[:2] if i==0 else B[1:]),x,y,{'b':'bub','w':'w','d':'bubd'})
            for (p,q),v in t.items(): c[p,q%H]=v; c[p,q%H+H]=v
        s.rule('.u%d{animation:up %ss linear infinite}'%(i,sec)); s.draw(c,'u%d'%i,'opacity=".85"')
    return s

def one(d): return {k:(v,v) for k,v in d.items()}
def stars():
    s=Scene(one(dict(haze='#1d2750',haze2='#2a3466',dim='#66739f',star='#eaf0ff',gold='#ffe2a0',blue='#a9c9ff',rose='#ffc4c9',m0='#fbf5e0',m1='#e9dfbd',m2='#cfc39c',m3='#2a315a',mt1='#1b2448',mt2='#151c3a',mtc='#5a689b',mtd='#3d4a78',h1='#10172f',h2='#0b1023',p1='#0c1328',p2='#080d1d',trunk='#080d1d',tent='#e08a4e',tentd='#a85f3a',fire='#ffcf5e',fired='#f08b3a',log='#3b2a25')),9)
    s.sky(['#070b1b','#0f1634','#232c5e','#3a3b70'],['#070b1b','#0f1634','#232c5e','#3a3b70'],318,11)
    c={}
    for _ in range(1500):
        t=s.r.random(); x=t*W; y=250-t*230+s.r.gauss(0,20); 
        if 0<=y<270: c[int(x),int(y)]='haze2' if abs(y-(250-t*230))<13 else 'haze'
    for _ in range(330): c[s.r.randint(0,W-1),s.r.randint(0,280)]='dim'
    s.draw(c)
    s.rule('@keyframes tw{0%,to{opacity:1}50%{opacity:.2}}')
    for i in range(7):
        c={}
        for n in range(22):
            x,y=s.r.randint(3,W-4),s.r.randint(4,262); k=s.r.choice(['star','star','star','gold','blue','rose'])
            if 470<x<560 and 70<y<170: continue
            if n<2:
                for q in range(-5,6): c[x+q,y]=c[x,y+q]='dim' if abs(q)>3 else k
                for a in(-1,1):
                    for b in(-1,1): c[x+a,y+b]='dim'
            elif n<7: put(c,'.s.\nsss\n.s.',x,y,{'s':k})
            else: c[x,y]=k
        s.rule('.t%d{animation:tw %.1fs ease-in-out -%.1fs infinite}'%(i,3.4+i*.7,i*1.1)); s.draw(c,'t%d'%i)
    c={}; cx,cy=516,118
    for y in range(-31,32):
        for x in range(-31,32):
            d=x*x+y*y
            if d<=30*30:
                sh=x*.75-y*.35; c[cx+x,cy+y]='m0' if sh>4 else 'm1' if sh>-8 else 'm2' if sh>-13 or (sh>-17 and (x+y)%2) else 'm3'
    for x,y,r in((10,-12,4),(18,6,5),(3,12,3),(22,-6,2),(8,2,2),(12,20,3)): disc(c,cx+x,cy+y,r,'m1' if x>12 else 'm2'); disc(c,cx+x+1,cy+y+1,r-1.5,'m2' if x>12 else 'm1')
    s.draw(c)
    for i,(x,y,sec) in enumerate([(90,30,17),(330,16,27)]):
        c={}
        for j in range(44):
            k='star' if j>34 else 'blue' if j>22 else 'dim'
            if j>10 or j%2: c[x+j,y+j//2]=k
        disc(c,x+44,y+22,1.5,'star')
        s.rule('@keyframes h%d{0%%{opacity:0;transform:translate(0,0)}1.5%%{opacity:1}6%%{opacity:0;transform:translate(190px,95px)}to{opacity:0;transform:translate(190px,95px)}}.h%d{opacity:0;animation:h%d %ss linear -%ss infinite}'%(i,i,i,sec,i*9)); s.draw(c,'h%d'%i)
    mountains(s,('mt1','mt2','mtc','mtd'),[(120,214,1.3),(300,238,1.5),(470,222,1.25),(600,206,1.3),(10,240,1.2)],352,13)
    h=s.ground('h1',328,[(9,.014,1),(3,.04,0)]); c={}
    for x in range(0,W,11): pine(c,x+s.r.randint(-3,3),h[x]+4,s.r.randint(16,34),('p1','p1','p1'),s.r)
    s.draw(c)
    h=s.ground('h2',364,[(6,.015,2),(2,.05,0)]); c={}
    for x,ph in((16,110),(50,84),(84,62),(118,44),(520,48),(556,70),(592,96),(628,118)): pine(c,x,h[x]+5,ph,('p2','p2','p2'),s.r)
    x,y=236,h[236]+4
    for j in range(25): 
        for i in range(-j,j+1): c[x+i,y-24+j]='tentd' if i>j*.25 else 'tent'
        if j>8:
            for i in range(-(j-8)//4,(j-8)//4+1): c[x-3+i,y-24+j]='fire'
    rect(c,x+44,y-2,16,3,'log'); rect(c,x+47,y-4,10,2,'log'); s.draw(c)
    a,b={},{}
    put(a,"....d....\n...dd....\n...dfd.d.\n.d.dffdd.\n.ddffffd.\n.dffffffd\n.dfffffd.",x+47,y-10,{'d':'fired','f':'fire'}); put(b,".....d...\n....dd...\n.d.dfd...\n.ddffd.d.\n.dffffdd.\ndffffffd.\n.dfffffd.",x+47,y-10,{'d':'fired','f':'fire'})
    s.two(a,b,1.1); return s

def rain():
    s=Scene(dict(cloud=('#8b9bb0','#303f52'),shade=('#73849a','#222f3f'),lit=('#a3b1c3','#3d4e63'),h1=('#a7b7c4','#23313f'),h2=('#8fa3ae','#1e2c37'),h2l=('#9db0b9','#273742'),p0=('#7d9a96','#28403f'),p1=('#668580','#1d3232'),p2=('#526f6b','#152626'),trunk=('#5e564e','#191a1b'),g=('#6f8f80','#1b2f2c'),gl=('#86a593','#2a443d'),gd=('#5c7a6d','#142421'),
      w0=('#c3d5e2','#3f5f79'),w1=('#a5bfd1','#2f4b62'),w2=('#8cabc1','#243c50'),rip=('#ecf5fa','#8fb4d2'),reed=('#58775f','#2f4d3f'),cat=('#8a6547','#5a4636'),d0=('#7797b8','#4c6b8b'),d1=('#567ca3','#7fa7cd'),wood=('#8d7158','#40372f'),woodd=('#6f5742','#2e2722'),lamp=('#ffe39a','#ffdc85'),glow=('#f5e6b8','#4b5a5e'),post=('#4d5560','#161d25')),17)
    s.sky(['#98a8b9','#b5c3cf','#d4dfe5'],['#0c131b','#16212c','#263643'],300)
    c={}
    for x in range(-60,W+60,62): cloud(c,x+s.r.randint(-10,10),s.r.randint(98,124),s.r.randint(96,130),s.r,('shade','shade','cloud'))
    rect(c,-70,0,W+140,72,'cloud')
    for x in range(-80,W+60,54): cloud(c,x+s.r.randint(-8,8),s.r.randint(72,92),s.r.randint(90,120),s.r,('cloud','shade','lit'))
    s.rule('@keyframes cl{from{transform:translateX(-26px)}to{transform:translateX(26px)}}.cl{animation:cl 50s ease-in-out infinite alternate}'); s.draw(c,'cl')
    s.ground('h1',286,[(12,.012,1),(4,.035,2)],rough=1); h=s.ground('h2',308,[(8,.014,0),(3,.05,1)],'h2l',2); c={}
    for x in range(4,W,14): pine(c,x+s.r.randint(-4,4),h[x]+3,s.r.randint(14,30),('p0','p1','p1'),s.r)
    s.draw(c)
    h=s.ground('g',338,[(5,.015,2),(2,.05,0)],'gl',3); tufts(s,h,110,['gl','gd'],2,56,5); c={}
    for x,ph in((18,92),(56,72),(92,54),(560,58),(594,78),(628,98)): pine(c,x,h[x]+8,ph,('p0','p1','p2'),s.r)
    s.draw(c)
    c={}; cx,cy=330,376
    for y in range(-19,20):
        for x in range(-152,153):
            v=(x/150)**2+(y/18)**2+.05*math.sin(x*.09)+.04*math.sin(x*.21+y)
            if v<=1: c[cx+x,cy+y]='w0' if v>.88 and y<0 else 'w2' if y>7+2*math.sin(x*.05) else 'w1'
    for n in range(60):
        x,y=cx+s.r.randint(-120,110),cy+s.r.randint(-11,11); l=s.r.randint(3,12)
        for i in range(l):
            if (x+i,y) in c: c[x+i,y]='w0'
    # a jetty and a lamp
    for j in range(3): rect(c,150,366+j*3,74,2,'wood'); rect(c,150,368+j*3,74,1,'woodd')
    for x in(166,192,218): rect(c,x,374,3,12,'woodd')
    rect(c,144,302,2,68,'post'); rect(c,141,368,8,3,'post'); rect(c,140,292,10,10,'post'); rect(c,142,294,6,7,'lamp'); rect(c,142,289,6,3,'post')
    for y in range(-20,21):
        for x in range(-20,21):
            d=math.hypot(x,y)
            if 7<d<13 and (x+y)%2==0 or 13<=d<19 and x%2==0 and y%2==0: c[145+x,297+y]='glow'
    for x in list(range(452,486,5))+list(range(190,204,6)):
        L=s.r.randint(20,34); y0=390 if x>400 else 396
        for j in range(L): c[x+(j//14),y0-j]='reed'
        rect(c,x+L//14-1,y0-L-6,3,8,'cat')
        for j in range(12): c[x+3+j//3,y0-j]='reed'
    s.draw(c)
    for g in range(3):
        a,b={},{}
        for n in range(6):
            x,y=cx+s.r.randint(-118,104),cy+s.r.randint(-10,11)
            put(a,"...r...\n.r...r.\n...r...\n..rrr..",x,y-3,{'r':'rip'}); 
            for q in range(-7,8):
                b[x+3+q,y+round(2*math.sqrt(1-(q/7.5)**2))]='rip'; b[x+3+q,y-round(2*math.sqrt(1-(q/7.5)**2))]='rip'
        s.two(a,b,1.3+g*.3,g*.5); s.out[-2:]=[s.wrap(''.join(s.out[-2:]),'wx')]
    s.rule('@keyframes rn{from{transform:translate(0,0)}to{transform:translate(-60px,%dpx)}}'%H)
    for i,(n,l,k,sec) in enumerate([(150,7,'d0',2.4),(80,13,'d1',1.7)]):
        c={}
        for _ in range(n):
            x,y=s.r.randint(0,W+64),s.r.randint(0,H-1)
            for j in range(l):
                for o in(0,1): c[x-j*3//20+o*60,y+j-o*H]=k
        s.rule('.n%d{animation:rn %ss linear infinite}'%(i,sec)); s.draw(c,'n%d'%i,'opacity=".8"'); s.around('wx')
    return s

def layers():
    """Rain and snow on their own, laid over any scene by live weather. Classes start with q."""
    out={}; rng=random.Random(5)
    def rain(drops,length,sec,i,op):
        c=set()
        for _ in range(drops):
            x,y=rng.randint(0,W+64),rng.randint(0,H-1)
            for j in range(length):
                for o in(0,1): c.add((x-j*3//20+o*60,y+j-o*H))
        return ('.qn%d{animation:qrn %ss linear infinite}'%(i,sec),'<path class="qd qn%d" opacity="%s" d="%s"/>'%(i,op,trace(c)))
    def snow(flakes,sec,sway,i,big):
        c=set(); shapes=['f'] if not big else ['ff\nff','.f.\nfff\n.f.','f']
        for _ in range(flakes):
            x,y=rng.randint(-8,W+4),rng.randint(0,H-1); k={}
            put(k,rng.choice(shapes),x,y,{'f':1})
            for (a,b) in k: c.add((a,b%H)); c.add((a,b%H-H))
        return ('@keyframes qw%d{from{transform:translateX(-%dpx)}to{transform:translateX(%dpx)}}.qw%d{animation:qw%d %ss ease-in-out infinite alternate}.qs%d{animation:qdn %ss linear infinite}'%(i,sway,sway,i,i,sec*.2,i,sec),
                '<g class="qw%d"><path class="qf qs%d" d="%s"/></g>'%(i,i,trace(c)))
    base=('@keyframes qrn{from{transform:translate(0,0)}to{transform:translate(-60px,%dpx)}}@keyframes qdn{from{transform:translateY(0)}to{transform:translateY(%dpx)}}'%(H,H)+
          '.qd{fill:light-dark(#5f82a8,#8fb4d8)}.qf{fill:light-dark(#ffffff,#eef4ff)}')
    kinds={'drizzle':[rain(70,4,3.2,0,.55)],'rain':[rain(140,7,2.3,0,.75),rain(50,11,1.8,1,.8)],'downpour':[rain(170,9,1.9,0,.8),rain(110,14,1.4,1,.85)],
           'flurries':[snow(70,40,8,0,False),snow(16,30,12,1,True)],'snow':[snow(130,34,10,0,False),snow(55,26,14,1,True)],'blizzard':[snow(170,22,24,0,False),snow(90,16,30,1,True)]}
    for name,parts in kinds.items(): out[name]=(base+''.join(p[0] for p in parts),'<g class="qx">'+''.join(p[1] for p in parts)+'</g>')
    return out

if __name__=='__main__':
    out=sys.argv[1]; ts=['// Pixel-art scenes, each a whole SVG. Written by scenes.py in this mod: edit the art there.','export const SCENES: Record<string, string> = {']
    for f in(winter,spring,summer,fall,forest,aquarium,stars,rain):
        v=f().svg(); n=f.__name__; ts.append('  %s: `%s`,'%(n,v))
        for mode,g in(('light',1),('dark',2)):
            open(f'{out}/{n}-{mode}.svg','w').write(re.sub(r'light-dark\(([^,]+),([^)]+)\)',lambda m:m[g],v).replace('viewBox=','width="1600" height="1000" viewBox=',1))
        print(n,len(v),v.count('<path'))
    st=['// The scenes cropped to a strip, for the New session page. Written by scenes.py.','export const STRIPS: Record<string, string> = {']
    for f in(winter,spring,summer,fall,forest,aquarium,stars,rain):
        n=f.__name__; VIEW=WINDOWS[n]; v=f().strip(); st.append('  %s: `%s`,'%(n,v)); print('strip',n,len(v))
        for mode,g in(('light',1),('dark',2)): open(f'{out}/strip-{n}-{mode}.svg','w').write(re.sub(r'light-dark\(([^,]+),([^)]+)\)',lambda m:m[g],v))
    open(out+'/strips.ts','w').write('\n'.join(st+['}','']))
    lt=['// Rain and snow drawn over any scene by live weather. Written by scenes.py.','export const LAYERS: Record<string, { css: string; body: string }> = {']
    for n,(css,body) in layers().items(): lt.append('  %s: { css: `%s`, body: `%s` },'%(n,css,body)); print('layer',n,len(css)+len(body))
    open(out+'/layers.ts','w').write('\n'.join(lt+['}','']))
    open(out+'/scenes.ts','w').write('\n'.join(ts+['}','']))
