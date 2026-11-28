import csv,re,unicodedata,difflib,sys,json
def norm(s):
    s=unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()
    s=re.sub(r'[^a-z0-9 ]',' ',s); return s.split()
def subseq(a,b):
    it=iter(b); return all(t in it for t in a)
def title_match(g,r):
    a,b=norm(g),norm(r)
    if subseq(a,b) or subseq(b,a): return True
    return difflib.SequenceMatcher(None,' '.join(a),' '.join(b)).ratio()>=0.95
def surname_in(sn,authors):
    sn=''.join(norm(sn)); au=' '.join(norm(authors)); return sn in au.replace(' ','') or sn in au
gen={r['id']:r for r in csv.DictReader(open('generated.csv'))}
log=list(csv.DictReader(open('log.tsv'),delimiter='\t'))
out=[]
for l in log:
    g=gen[l['id']]
    tm=title_match(g['title'],l['returned_title'])
    am=surname_in(g['first_author'],l['first_authors'])
    ym=abs(int(l['year'])-int(g['year']))<=1
    if tm and am and ym: c='VERIFIED'
    elif tm: c='PARTIAL'
    else: c='NOT FOUND (different paper returned)'
    out.append(dict(id=l['id'],domain=g['domain'],cls=c,title_match=tm,author_match=am,year_ok=ym,stated=g['first_author']+' '+g['year'],returned=l['first_authors'].split(';')[0]+' '+l['year'],instrument=l['instrument'],note=l['note']))
json.dump(out,open('scored_firstpass.json','w'),indent=1)
import collections
print(collections.Counter(o['cls'] for o in out))
for o in out:
    if o['cls']!='VERIFIED': print(o['id'],o['cls'],o['title_match'],o['author_match'],o['year_ok'],o['stated'],'|',o['returned'])
