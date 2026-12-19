import re,glob,html,os
from html.parser import HTMLParser
D=os.path.expanduser('~/.cache/allegro-sources/omt')
SKIP=('script','style','nav','header','footer','svg','audio','noscript')
class P(HTMLParser):
    def __init__(s):
        super().__init__(); s.out=[]; s.skip=0; s.title=''; s.in_title=False
    def handle_starttag(s,t,a):
        if t in SKIP: s.skip+=1
        if t=='title': s.in_title=True
        if t in('p','h1','h2','h3','h4','li','br','tr','div'): s.out.append('\n')
    def handle_endtag(s,t):
        if t in SKIP: s.skip=max(0,s.skip-1)
        if t=='title': s.in_title=False
    def handle_data(s,d):
        if s.in_title: s.title+=d
        elif not s.skip: s.out.append(d)
index=[]
for f in sorted(glob.glob(D+'/*.html')):
    p=P(); p.feed(open(f,errors='ignore').read())
    slug=os.path.basename(f)[:-5]
    title=p.title.strip().split(' – Open Music Theory')[0]
    t=re.sub(r'\n\s*\n+','\n',html.unescape(''.join(p.out))).strip()
    open(f[:-5]+'.txt','w').write(f'TITLE: {title}\nURL: https://viva.pressbooks.pub/openmusictheory/chapter/{slug}/\n\n{t}\n')
    index.append(f'{slug} | {title}')
open(D+'/index.txt','w').write('\n'.join(index)+'\n')
print(len(index))
