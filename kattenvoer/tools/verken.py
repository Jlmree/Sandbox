import json,re,urllib.request,urllib.error,urllib.robotparser,urllib.parse,gzip
UA='KattenvoerPrijswaakhond/1.0 (+https://github.com/Jlmree/Sandbox)'
def get(u):
    r=urllib.request.Request(u,headers={'User-Agent':UA,'Accept':'text/html,*/*;q=0.8','Accept-Language':'nl-NL,nl','Accept-Encoding':'gzip'})
    with urllib.request.urlopen(r,timeout=30) as f:
        b=f.read(); return f.status,(gzip.decompress(b) if f.headers.get('Content-Encoding')=='gzip' else b).decode('utf-8','replace')
for l in json.load(open('kattenvoer/prijzen/links.json'))['links']:
    u=l['url']; print('\n#####',l['winkel'],l['kg'],u)
    try:
        p=urllib.parse.urlsplit(u); rp=urllib.robotparser.RobotFileParser()
        try: rp.parse(get(f'{p.scheme}://{p.netloc}/robots.txt')[1].splitlines()); print('robots',rp.can_fetch(UA,u)); ok=rp.can_fetch(UA,u)
        except Exception as e: print('robots?',e); ok=True
        if not ok: continue
        s,h=get(u); print(s,len(h))
    except Exception as e: print('FOUT',type(e).__name__,e); continue
    for m in re.findall(r'<script[^>]*ld\+json[^>]*>(.*?)</script>',h,re.S|re.I):
        if re.search(r'"Product(Group)?"',m): print('LD',re.sub(r'\s+',' ',re.sub(r'"(description|review|reviewBody)"\s*:\s*("(\\.|[^"\\])*"|\[.*?\])','',m))[:1500])
    for m in re.findall(r'<meta[^>]*(?:price|availability)[^>]*>',h)[:8]: print('META',m[:200])
    b=re.sub(r'<(script|style)\b.*?</\1>','',h,flags=re.S|re.I)
    n=0
    for m in re.finditer(r'Actie geldig|% korting|gratis!|class="[^"]*(?:old|special|strike|was|regular)[-_ ]?price',b,re.I):
        print('CTX',re.sub(r'\s+',' ',b[max(0,m.start()-150):m.end()+250])); n+=1
        if n>4: break
