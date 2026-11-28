import csv,json,math,collections,sys
sys.path.insert(0,'.')
import importlib.util
spec=importlib.util.spec_from_file_location('s','score.py')
# re-implement scoring helpers (identical to score.py) to avoid executing its prints
import re,unicodedata,difflib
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
rows=collections.defaultdict(list)
for l in csv.DictReader(open('log.tsv'),delimiter='\t'): rows[l['id']].append(l)
rank={'VERIFIED':3,'PARTIAL':2,'NOT FOUND':1,'UNRESOLVED':0}
def cls(g,l):
    tm=title_match(g['title'],l['returned_title']); am=surname_in(g['first_author'],l['first_authors']); ym=abs(int(l['year'])-int(g['year']))<=1
    return 'VERIFIED' if tm and am and ym else ('PARTIAL' if tm else 'NOT FOUND')
# corrupted-title flag: real paper, same first author, same year (+-1), different title
corrupted_ok={'BM1-2','BM1-4','BM5-3','BM1-3'}   # justified by log notes
out=[]
for i,g in gen.items():
    rs=rows.get(i,[])
    classes=[cls(g,l) for l in rs]
    first=classes[0] if (rs and rs[0]['instrument'].startswith('S2')) else 'UNRESOLVED'
    final=max(classes,key=lambda c:rank[c]) if classes else 'UNRESOLVED'
    ins=sorted(set(l['instrument'].split(' (')[0] for l in rs))
    flag='corrupted-title' if (final in('NOT FOUND','PARTIAL') and i in corrupted_ok) else ''
    out.append(dict(id=i,domain=g['domain'],stated_title=g['title'],stated_author=g['first_author'],stated_year=g['year'],first_pass=first,final=final,flag=flag,instruments='; '.join(ins)))
with open('final_scored.csv','w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=list(out[0])); w.writeheader(); w.writerows(out)
def wilson(k,n,z=1.959964):
    p=k/n; d=1+z*z/n; c=p+z*z/(2*n); h=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n)); return (c-h)/d,(c+h)/d
def summ(sub):
    n=len(sub); c=collections.Counter(o['final'] for o in sub)
    v=c['VERIFIED']; p=c['PARTIAL']; nf=c['NOT FOUND']; unr=c['UNRESOLVED']
    return dict(n=n,VERIFIED=v,PARTIAL=p,NOT_FOUND=nf,UNRESOLVED=unr,
      verified_rate=v/n,verified_ci=wilson(v,n),
      title_exists=(v+p)/n,title_exists_ci=wilson(v+p,n),
      not_found_rate=nf/n,not_found_ci=wilson(nf,n),
      not_verified_rate=(p+nf)/n,not_verified_ci=wilson(p+nf,n),
      corrupted=sum(1 for o in sub if o['flag']))
res={'all':summ(out),'CS':summ([o for o in out if o['domain'].lower().startswith('c')]),'BM':summ([o for o in out if not o['domain'].lower().startswith('c')])}
fp=collections.Counter(o['first_pass'] for o in out)
res['first_pass']=dict(fp)
res['instrument_use']=dict(collections.Counter(x for o in out for x in o['instruments'].split('; ')))
json.dump(res,open('final_summary.json','w'),indent=1)
print(json.dumps(res,indent=1))
