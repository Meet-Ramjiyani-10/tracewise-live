from io import BytesIO
from xml.sax.saxutils import escape
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor

def make_report(events):
    out=BytesIO()
    doc=SimpleDocTemplate(out,pagesize=A4,leftMargin=44,rightMargin=44,topMargin=88,bottomMargin=62,title='Tracewise | Synthetic investigation')
    latest=events[0]
    record=latest['record']
    blocks=[]
    def add(t,level=0):
        text=escape(str(t).replace('₹','INR ').replace('→',' to ').replace('•',' / ')).replace('\n','<br/>')
        style=ParagraphStyle('body',fontName='Helvetica-Bold' if level else 'Helvetica',
           fontSize=[10,13,19][level],leading=[15,18,24][level],textColor=HexColor('#006e65' if level==1 else '#152e43'),
           spaceAfter=6,spaceBefore=8 if level else 0,keepWithNext=bool(level))
        blocks.append(Paragraph(text,style))
    def frame(c,d):
        c.setFillColor(HexColor('#112b41'));c.rect(0,776,596,66,fill=1,stroke=0)
        c.setFillColorRGB(1,1,1);c.setFont('Helvetica-Bold',15);c.drawString(44,802,'TRACEWISE    /    CASE FILE')
        c.setFont('Helvetica',10);c.drawRightString(551,802,'SYNTHETIC   /   REVIEW ONLY')
        c.setFillColor(HexColor('#455971'));c.drawString(44,33,'Analyst-supplied snapshot. Verify source records before acting.')
        c.drawRightString(550,33,'Page '+str(d.page))
    add('Account '+record['account']+'  /  '+record['status'],2)
    add('Case '+latest['id']+'   /   Revision '+str(latest['rev']))
    add(record['context'])
    add('Review score %.2f / 100     •     Threshold %.2f'%(record['score'],record['threshold']),1)
    add(record['summary'])
    add('Evidence and alternative explanations',1)
    for item in record['checks']:add(item)
    add('Selected transfer trail',1)
    for line in record['trail']:add(line)
    add('Decision history  /  newest first',1)
    for e in events:
        r=e['record']
        add(f"v{e['rev']}    {e['at']}    /    {r['analyst']}    /    {r['status']}",1)
        add(r['note'] or 'No note supplied.')
    add('Limits',1)
    add('Scores indicate potential risk for review. They do not establish wrongdoing. FIFO allocates observed credits in order and cannot establish ownership or recovery. Reviewer aliases are self-reported.')
    doc.build(blocks,onFirstPage=frame,onLaterPages=frame)
    return out.getvalue()
