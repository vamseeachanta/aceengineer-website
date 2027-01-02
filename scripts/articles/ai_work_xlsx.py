import zipfile,re,sys,html
def sheets(path):
    z=zipfile.ZipFile(path)
    ss=[]
    if 'xl/sharedStrings.xml' in z.namelist():
        x=z.read('xl/sharedStrings.xml').decode()
        for si in re.findall(r'<si>(.*?)</si>',x,re.S):
            ss.append(html.unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>',si,re.S))))
    wb=z.read('xl/workbook.xml').decode()
    names=re.findall(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"',wb)
    rels=dict(re.findall(r'Id="([^"]+)"[^>]*Target="([^"]+)"',z.read('xl/_rels/workbook.xml.rels').decode()))
    rels.update({a:b for b,a in re.findall(r'Target="([^"]+)"[^>]*Id="([^"]+)"',z.read('xl/_rels/workbook.xml.rels').decode())})
    out={}
    for n,rid in names:
        t=rels[rid].lstrip('/'); t=t if t.startswith('xl/') else 'xl/'+t
        x=z.read(t).decode()
        rows=[]
        for r in re.findall(r'<row[^>]*>(.*?)</row>',x,re.S):
            row={}
            for c in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)',r,re.S):
                col,attrs,body=c.groups();body=body or ''
                v=re.search(r'<v>(.*?)</v>',body,re.S)
                if 't="s"' in attrs and v: val=ss[int(v.group(1))]
                elif 't="inlineStr"' in attrs: val=html.unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>',body,re.S)))
                else: val=v.group(1) if v else None
                row[col]=val
            rows.append(row)
        out[n]=rows
    return out
if __name__=='__main__':
    s=sheets(sys.argv[1])
    for n,rows in s.items():
        print('==',n,len(rows))
        for r in rows[:6]: print({k:(v[:40] if isinstance(v,str) else v) for k,v in list(r.items())[:10]})
