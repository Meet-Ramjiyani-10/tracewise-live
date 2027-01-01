import re
from io import BytesIO
from xml.sax.saxutils import escape
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, SimpleDocTemplate

_XML_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_STYLES = [
    ParagraphStyle("tw_body", fontName="Helvetica", fontSize=10, leading=15, textColor=HexColor("#14213D"), spaceAfter=6),
    ParagraphStyle("tw_h2", fontName="Helvetica-Bold", fontSize=13, leading=18, textColor=HexColor("#0F766E"), spaceBefore=9, spaceAfter=5, keepWithNext=True),
    ParagraphStyle("tw_h1", fontName="Helvetica-Bold", fontSize=19, leading=24, textColor=HexColor("#14213D"), spaceAfter=6, keepWithNext=True),
]
_STATUS_LABEL = {"Close": "Dismissed", "Request records": "Need information"}


def _safe_text(val: object) -> str:
    s = str(val).replace("₹", "INR ").replace("→", " to ").replace("•", " / ").replace("—", "-")
    s = _XML_CTRL.sub("", s)
    # Keep PDF rendering resilient on standard WinAnsi Helvetica fonts.
    s = s.encode("latin-1", errors="replace").decode("latin-1")
    return escape(s).replace("\n", "<br/>")


def make_report(events):
    out = BytesIO()
    doc = SimpleDocTemplate(
        out, pagesize=A4, leftMargin=44, rightMargin=44, topMargin=88, bottomMargin=62,
        title="Tracewise | Synthetic investigation",
    )
    latest = events[0]
    record = latest["record"]
    blocks = []

    def add(t, level=0):
        blocks.append(Paragraph(_safe_text(t), _STYLES[level]))

    def frame(c, d):
        c.setFillColor(HexColor("#14213D"))
        c.rect(0, 776, 596, 66, fill=1, stroke=0)
        c.setFillColorRGB(1, 1, 1)
        c.setFont("Helvetica-Bold", 15)
        c.drawString(44, 802, "TRACEWISE    /    CASE FILE")
        c.setFont("Helvetica", 10)
        c.drawRightString(551, 802, "SYNTHETIC   /   REVIEW ONLY")
        c.setFillColor(HexColor("#5B6577"))
        c.drawString(44, 33, "Analyst-supplied snapshot. Verify source records before acting.")
        c.drawRightString(550, 33, "Page " + str(d.page))

    st_label = _STATUS_LABEL.get(record["status"], record["status"])
    add(f"Account {record['account']}  /  {st_label}", 2)
    add(f"Case {latest['id']}   /   Revision {latest['rev']}")
    add(record["context"])
    add(f"Review score {record['score']:.2f} / 100     /     Threshold {record['threshold']:.2f}", 1)
    add(record["summary"])
    add("Evidence and alternative explanations", 1)
    for item in record["checks"]:
        add(item)
    add("Selected transfer trail", 1)
    for line in record["trail"]:
        add(line)
    add("Decision history  /  newest first", 1)
    for e in events:
        r = e["record"]
        add(f"v{e['rev']}    {e['at']}    /    {r['analyst']}    /    {_STATUS_LABEL.get(r['status'], r['status'])}", 1)
        add(r["note"] or "No note supplied.")
    add("Limits", 1)
    add("Scores indicate potential risk for review. They do not establish wrongdoing. FIFO allocates observed credits in order and cannot establish ownership or recovery. Reviewer aliases are self-reported.")
    doc.build(blocks, onFirstPage=frame, onLaterPages=frame)
    return out.getvalue()
