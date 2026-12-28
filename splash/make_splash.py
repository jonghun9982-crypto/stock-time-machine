# v6 iOS 홈 화면 앱 구동 이미지 만들기 (HTML 구동 화면과 같은 그림: 그라데이션 + 가운데 아이콘 + 작은 원형 로딩)
# 실행: python3 splash/make_splash.py   (Pillow 필요)
import os, math
from PIL import Image, ImageDraw, ImageFilter
here=os.path.dirname(os.path.abspath(__file__))
icon=Image.open(os.path.join(here,'..','icons','icon-512.png')).convert('RGBA')
DEVS=[(320,568,2),(375,667,2),(375,812,3),(390,844,3),(393,852,3),(402,874,3),(414,736,3),(414,896,2),(414,896,3),(428,926,3),(430,932,3),(440,956,3),(768,1024,2),(810,1080,2),(820,1180,2),(834,1112,2),(834,1194,2),(1024,1366,2)]
def hx(c): return tuple(int(c[i:i+2],16) for i in (1,3,5))
TH={'dark':dict(stops=[(0,'#0a1220'),(.40,'#0f1f36'),(.78,'#143a55'),(1,'#175a66')],rad=(43,86,140),rada=.50,ring=(255,255,255,.25),top=(127,216,227),shadow=(0,0,0,.35)),
    'light':dict(stops=[(0,'#dbe6f3'),(.42,'#c9dcf0'),(.76,'#bcd9ea'),(1,'#bfe0e2')],rad=(255,255,255),rada=.55,ring=(20,58,85,.18),top=(29,111,138),shadow=(15,35,60,.22))}
def lerp(a,b,t): return tuple(a[i]+(b[i]-a[i])*t for i in range(3))
def bg(W,H,th):
    st=[(o,hx(c)) for o,c in th['stops']]
    ang=math.radians(160); dx,dy=math.sin(ang),-math.cos(ang)
    L=abs(W*dx)+abs(H*dy)
    # 작은 크기로 계산 후 확대
    sw,sh=max(2,W//6),max(2,H//6)
    im=Image.new('RGB',(sw,sh)); px=im.load()
    cx,cy=W*.5,H*.38; rx,ry=W*.9,H*.6
    for y in range(sh):
        Y=(y+.5)/sh*H
        for x in range(sw):
            X=(x+.5)/sw*W
            t=((X-W/2)*dx+(Y-H/2)*dy)/L+.5; t=min(1,max(0,t))
            for i in range(len(st)-1):
                if st[i][0]<=t<=st[i+1][0]:
                    c=lerp(st[i][1],st[i+1][1],(t-st[i][0])/(st[i+1][0]-st[i][0])); break
            d=math.hypot((X-cx)/rx,(Y-cy)/ry)
            a=th['rad_a']*max(0,1-d/.70) if d<.70 else 0
            # 부드럽게
            a=th['rad_a']*(1-d/.70)**1.6 if d<.70 else 0
            px[x,y]=tuple(int(round(v)) for v in lerp(c,th['rad'],a))
    return im.resize((W,H),Image.BICUBIC)
def rmask(size,r):
    m=Image.new('L',(size*4,size*4),0); ImageDraw.Draw(m).rounded_rectangle([0,0,size*4-1,size*4-1],radius=r*4,fill=255)
    return m.resize((size,size),Image.LANCZOS)
def make(W,H,scale,theme):
    th=dict(TH[theme]); th['rad_a']=th['rada']
    im=bg(W,H,th).convert('RGBA')
    S=96*scale; R=24*scale
    x0=(W-S)//2; y0=(H-(96+44+30)*scale)//2
    # 그림자
    sh=Image.new('RGBA',(W,H),(0,0,0,0)); col=th['shadow']
    ImageDraw.Draw(sh).rounded_rectangle([x0,y0+10*scale,x0+S,y0+S+10*scale],radius=R,fill=col[:3]+(int(255*col[3]),))
    sh=sh.filter(ImageFilter.GaussianBlur(15*scale)); im=Image.alpha_composite(im,sh)
    ic=icon.resize((S,S),Image.LANCZOS); ic.putalpha(rmask(S,R)); im.paste(ic,(x0,y0),ic)
    # 스피너
    d=30*scale; bw=3*scale; sx=(W-d)//2; sy=y0+S+44*scale
    ov=Image.new('RGBA',(W*1,H*1),(0,0,0,0)); dr=ImageDraw.Draw(ov)
    box=[sx,sy,sx+d,sy+d]
    rc=th['ring']; dr.ellipse(box,outline=rc[:3]+(int(255*rc[3]),),width=bw)
    dr.arc(box,start=-90,end=0,fill=th['top']+(255,),width=bw)
    im=Image.alpha_composite(im,ov)
    return im.convert('RGB')
n=0
for w,h,s in DEVS:
    for o in ('portrait','landscape'):
        W,H=(w*s,h*s) if o=='portrait' else (h*s,w*s)
        for t in ('dark','light'):
            make(W,H,s,t).save(os.path.join(here,f'launch-{w}x{h}@{s}x-{o}-{t}.png'),optimize=True); n+=1
print(n,'images')
