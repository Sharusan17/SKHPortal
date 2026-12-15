"""Service and MOT invoice PDF, A4, in one of four styles picked per business:

- workshop: company and bank details at the top, grey section bars (like a garage's workshop invoice)
- classic:  the car sales invoice look: logo, big title, invoice details in an outlined panel
- banner:   a band of the business's colour across the top, coloured section bars and total
- minimal:  plain and airy: thin rules, small grey headings, colour only on the total
- modern:   a colour stripe down the left, details in soft rounded boxes, a big total panel

Every style has the same content: Invoice To and the invoice details, Vehicle Details, Work Carried
Out (prices before VAT), notes, the VAT breakdown and Labour / Parts / Sub-total / VAT / Total, and
the bank details. Fonts come from the car sales invoice. `d` comes from service_invoices.document."""
from decimal import Decimal
from pathlib import Path

from reportlab.lib.colors import Color, HexColor, black, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas

from invoice_pdf import NAVY, S_BODY, S_PANEL, S_SMALL, _fonts, money

GREY = Color(0.42, 0.45, 0.5)
LIGHT = Color(0.94, 0.95, 0.97)
BAR = Color(0.88, 0.9, 0.93)
L, R = 48.0, 547.0  # left and right edges of the content
STYLES = ("workshop", "classic", "banner", "minimal", "modern")


def _m(v) -> str:
    return money(float(Decimal(str(v))))


def _nett(it) -> Decimal:
    """A line's price each before VAT (prices are stored as the customer pays them)."""
    p = Decimal(it["price"])
    return p * 5 / 6 if it.get("vat") else p


def _tint(c: Color, amount: float) -> Color:
    """The colour mixed with white (amount 0..1 of white)."""
    return Color(c.red + (1 - c.red) * amount, c.green + (1 - c.green) * amount, c.blue + (1 - c.blue) * amount)


def build(d: dict, out, logo=None) -> None:
    F, SCALE = _fonts()
    style = d.get("style") if d.get("style") in STYLES else "workshop"
    try:
        accent = HexColor(d.get("colour") or "#042433")
    except (ValueError, TypeError):
        accent = NAVY
    c = canvas.Canvas(out, pagesize=A4)
    c.setTitle(f"Invoice {d['invoice_no']} {d['reg']}".strip())
    c.setAuthor(d["seller"]["name"])
    sel = d["seller"]
    logo = Path(logo) if logo else None
    has_logo = bool(logo and logo.exists())

    def width(s, font="R", size=S_BODY):
        return pdfmetrics.stringWidth(str(s), F[font], size) * SCALE

    def t(x, y, s, font="R", size=S_BODY, colour=black):
        c.setFillColor(colour)
        tx = c.beginText(x, y)
        tx.setFont(F[font], size)
        tx.setHorizScale(SCALE * 100)
        tx.textOut(str(s))
        c.drawText(tx)
        c.setFillColor(black)

    def tr(x, y, s, font="R", size=S_BODY, colour=black):
        t(x - width(s, font, size), y, s, font, size, colour)

    def draw_logo(x, y_top, w=96.0, h=52.5):
        c.drawImage(str(logo), x, y_top - h, width=w, height=h, mask="auto", preserveAspectRatio=True, anchor="w")

    def heading(y, title):
        """A section heading across the page ('Vehicle Details'), drawn in the style's way."""
        if style == "workshop":
            c.setFillColor(BAR)
            c.setStrokeColor(accent)
            c.setLineWidth(0.8)
            c.rect(L, y - 5, R - L, 17, stroke=1, fill=1)
            t(L + 6, y, title, "B", S_BODY)
        elif style == "banner":
            c.setFillColor(accent)
            c.rect(L, y - 5, R - L, 17, stroke=0, fill=1)
            t(L + 6, y, title, "B", S_BODY, colour=white)
        elif style == "classic":
            t(L, y, title, "B", S_BODY + 1, colour=accent)
            c.setStrokeColor(accent)
            c.setLineWidth(1.2)
            c.line(L, y - 5, R, y - 5)
        elif style == "modern":
            c.setFillColor(accent)
            c.circle(L + 3, y + 3, 3, stroke=0, fill=1)
            t(L + 12, y, title, "B", S_BODY + 1, colour=accent)
        else:  # minimal
            t(L, y, title.upper(), "B", S_SMALL, colour=GREY)
            c.setStrokeColor(LIGHT)
            c.setLineWidth(0.8)
            c.line(L, y - 5, R, y - 5)
        c.setStrokeColor(black)
        c.setFillColor(black)

    title = f"{d['kind_label'].upper()} INVOICE"
    bank = [x for x in (f"Account Name - {sel['name']}" if sel.get("sort_code") or sel.get("account_no") else None,
                        f"Sort Code - {sel['sort_code']}" if sel.get("sort_code") else None,
                        f"Account No - {sel['account_no']}" if sel.get("account_no") else None) if x]
    contact = [x for x in (sel.get("phone"), sel.get("email"), sel.get("website")) if x]

    # ---------------------------------------------------------------- header
    if style == "banner":
        top = 842.0
        c.setFillColor(accent)
        c.rect(0, top - 108, 595.3, 108, stroke=0, fill=1)
        if has_logo:
            c.setFillColor(white)
            c.roundRect(L - 6, top - 92, 112, 66, 6, stroke=0, fill=1)
            draw_logo(L, top - 32, 100, 54)
        else:
            t(L, top - 60, sel["name"], "B", 18, colour=white)
        tr(R, top - 52, title, "B", 18, colour=white)
        tr(R, top - 70, d["invoice_no"], "B", S_BODY + 1, colour=_tint(accent, 0.75))
        y = top - 128
        line = " · ".join(x for x in [", ".join(d.get("seller_address") or []), *contact] if x)
        for part in simpleSplit(line, F["R"], S_PANEL, (R - L) / SCALE)[:2]:
            t(L, y, part, size=S_PANEL, colour=GREY)
            y -= 11
        if sel.get("vat_no"):
            t(L, y, f"VAT No. {sel['vat_no']}", size=S_PANEL, colour=GREY)
            y -= 11
        y -= 18
    elif style == "modern":
        c.setFillColor(accent)
        c.rect(0, 0, 14, 842, stroke=0, fill=1)
        c.setFillColor(_tint(accent, 0.6))
        c.rect(14, 0, 3, 842, stroke=0, fill=1)
        if has_logo:
            draw_logo(L, 806, 90, 50)
            y = 742
        else:
            t(L, 788, sel["name"], "B", 16, colour=accent)
            y = 770
        for line in [", ".join((d.get("seller_address") or [])[:4]), " · ".join(contact)]:
            if line:
                t(L, y, line, size=S_SMALL, colour=GREY)
                y -= 10
        if sel.get("vat_no"):
            t(L, y, f"VAT No. {sel['vat_no']}", size=S_SMALL, colour=GREY)
            y -= 10
        tr(R, 788, title.title(), "B", 24, colour=accent)
        c.setFillColor(_tint(accent, 0.88))
        w = width(d["invoice_no"], "B", S_BODY + 1) + 20
        c.roundRect(R - w, 758, w, 18, 9, stroke=0, fill=1)
        tr(R - 10, 763, d["invoice_no"], "B", S_BODY + 1, colour=accent)
        y -= 26
    elif style == "minimal":
        if has_logo:
            draw_logo(L, 806, 84, 46)
            y_name = 748
        else:
            t(L, 788, sel["name"], "B", 14)
            y_name = 770
        y = y_name
        for line in [*(d.get("seller_address") or [])[:4], *contact]:
            t(L, y, line, size=S_SMALL, colour=GREY)
            y -= 10
        if sel.get("vat_no"):
            t(L, y, f"VAT No. {sel['vat_no']}", size=S_SMALL, colour=GREY)
            y -= 10
        tr(R, 790, title.title(), "R", 22)
        tr(R, 772, d["invoice_no"], "B", S_BODY, colour=accent)
        y -= 28
    else:  # workshop and classic: logo/name top left
        if has_logo:
            draw_logo(L, 804.5)
            y = 740.0
        else:
            t(L, 780, sel["name"], "B", 15)
            y = 764.0
        if style == "workshop":
            for line in (d.get("seller_address") or [])[:5]:
                t(L, y, line, size=S_PANEL)
                y -= 11
            if sel.get("vat_no"):
                y -= 6
                t(L, y, f"VAT No. {sel['vat_no']}", size=S_PANEL)
            yl = y
            y = 790.0
            for line in contact:
                tr(R, y, line, size=S_PANEL)
                y -= 12
            if bank:
                y -= 8
                tr(R, y, "Bank Details:", "B", S_SMALL)
                for line in bank:
                    y -= 10
                    tr(R, y, line, size=S_SMALL)
            y = min(yl, y) - 34
        else:  # classic
            yr = 790.0
            t_ = [*(d.get("seller_address") or [])[:4], *contact]
            for line in t_:
                tr(R, yr, line, size=S_PANEL)
                yr -= 11
            y = min(y, yr + 8)
            t(L, y - 8, title, "B", 18, colour=accent)
            y -= 44

    # ---------------------------------------------------------------- invoice to + details
    t(L, y, "Invoice To" if style != "workshop" else "Invoice To Name & Address", "B", S_PANEL,
      colour=GREY if style == "minimal" else black)
    lines = [d["customer_name"], *d.get("customer_address", [])][:5]
    yy = y - 13
    for i, line in enumerate(lines):
        t(L, yy, str(line).upper() if style == "workshop" else line, "B" if i == 0 and style != "workshop" else "R",
          S_PANEL)
        yy -= 11
    for line in (d.get("customer_phone"), d.get("customer_email")):
        if line:
            t(L, yy, line, size=S_PANEL)
            yy -= 11
    left_end = yy

    rows = [("Invoice Date", d["invoice_date_uk"]), ("Customer Ref", d.get("customer_ref")),
            ("Jobsheet No", d.get("job_no"))]
    if style == "modern":
        bx, bw, bh = 330.0, (R - 330.0 - 8) / 2, 30
        boxes = [("Invoice Date", d["invoice_date_uk"]), ("Jobsheet No", d.get("job_no") or "-"),
                 ("Customer Ref", d.get("customer_ref") or "-"), ("Mileage", d.get("mileage") or "-")]
        for i, (label, val) in enumerate(boxes):
            x = bx + (i % 2) * (bw + 8)
            top = y + 10 - (i // 2) * (bh + 6)
            c.setFillColor(_tint(accent, 0.92))
            c.roundRect(x, top - bh, bw, bh, 6, stroke=0, fill=1)
            t(x + 8, top - 11, label.upper(), "B", S_SMALL - 1, colour=GREY)
            t(x + 8, top - 23, str(val)[:22], "B", S_PANEL)
        yy = y + 10 - 2 * (bh + 6)
    elif style == "classic":
        rows = [("Invoice No", d["invoice_no"]), *rows, ("VAT Number", sel.get("vat_no") or "-")]
        box_top = y + 12
        box_h = len(rows) * 16 + 12
        c.setStrokeColor(accent)
        c.setLineWidth(1)
        c.rect(340.0, box_top - box_h, R - 340.0, box_h)
        c.setStrokeColor(black)
        yy = box_top - 16
        for i, (label, val) in enumerate(rows):
            t(350.0, yy, label, size=S_PANEL)
            tr(R - 10, yy, val or "-", "B" if i == 0 else "R", S_PANEL)
            yy -= 16
        yy = box_top - box_h - 4
    else:
        px, vx = 360.0, 440.0
        if style == "workshop":
            tr(R, y + 18, title, "B", 13, colour=accent)
            t(px, y, "Invoice:", "B", S_BODY + 1)
            t(vx, y, d["invoice_no"], "B", S_BODY + 1)
            yy = y - 14
        else:
            yy = y
        for label, val in rows:
            t(px, yy, f"{label}:" if style == "workshop" else label, "B" if style == "workshop" else "R", S_PANEL,
              colour=black if style == "workshop" else GREY)
            t(vx, yy, val or "-", size=S_PANEL)
            yy -= 12
    y = min(left_end, yy) - 20

    # ---------------------------------------------------------------- vehicle
    heading(y, "Vehicle Details")
    y -= 20
    x0 = L + 6 if style in ("workshop", "banner") else (L + 12 if style == "modern" else L)
    t(x0, y, "Reg:", "B", S_PANEL)
    t(x0 + 44, y, d.get("reg") or "-", size=S_PANEL)
    t(250, y, "Chassis No:", "B", S_PANEL)
    t(305, y, d.get("vin") or "-", size=S_PANEL)
    t(440, y, "Mileage:", "B", S_PANEL)
    tr(R - 6, y, f"{d['mileage']} miles" if d.get("mileage") else "-", size=S_PANEL)
    y -= 13
    t(x0, y, "Vehicle:", "B", S_PANEL)
    t(x0 + 44, y, (d.get("make_model") or "-")[:34], size=S_PANEL)
    t(250, y, "Engine No:", "B", S_PANEL)
    t(305, y, d.get("engine_no") or "-", size=S_PANEL)
    y -= 28

    # ---------------------------------------------------------------- work
    heading(y, "Work Carried Out")
    y -= 22
    x_desc, x_type, x_qty, x_price, x_vat, x_amt = x0, 330.0, 385.0, 445.0, 490.0, R - 6
    hc = GREY if style == "minimal" else black
    t(x_desc, y, "Description", "B", S_PANEL, colour=hc)
    t(x_type, y, "Type", "B", S_PANEL, colour=hc)
    tr(x_qty, y, "Qty", "B", S_PANEL, colour=hc)
    tr(x_price, y, "Price", "B", S_PANEL, colour=hc)
    tr(x_vat, y, "VAT", "B", S_PANEL, colour=hc)
    tr(x_amt, y, "Total Nett", "B", S_PANEL, colour=hc)
    y -= 16
    for n, it in enumerate(d["items"]):
        qty = Decimal(it["qty"])
        desc = simpleSplit(it["desc"], F["R"], S_PANEL, (x_type - 12 - x_desc) / SCALE) or [""]
        if style == "banner" and n % 2 == 0:
            c.setFillColor(_tint(accent, 0.93))
            c.rect(L, y - 4 - 11 * len(desc[1:2]), R - L, 14 + 11 * len(desc[1:2]), stroke=0, fill=1)
            c.setFillColor(black)
        t(x_desc, y, desc[0], size=S_PANEL)
        t(x_type, y, "Parts" if it.get("type") == "parts" else "Labour", size=S_PANEL)
        tr(x_qty, y, it["qty"], size=S_PANEL)
        tr(x_price, y, _m(_nett(it)), size=S_PANEL)
        tr(x_vat, y, "20%" if it.get("vat") else "0%", size=S_PANEL, colour=black if it.get("vat") else GREY)
        tr(x_amt, y, _m(qty * _nett(it)), size=S_PANEL)
        for more in desc[1:2]:
            y -= 11
            t(x_desc, y, more, size=S_PANEL)
        y -= 14
        if style in ("classic", "minimal", "modern"):
            c.setStrokeColor(LIGHT)
            c.setLineWidth(0.6)
            c.line(L, y + 9, R, y + 9)
            c.setStrokeColor(black)

    if d.get("notes"):
        y -= 2
        t(x_desc, y, "Notes:", "B", S_PANEL)
        wrapped = [w for part in d["notes"].splitlines()
                   for w in (simpleSplit(part, F["R"], S_PANEL, 420 / SCALE) or [""])]
        for line in wrapped[:8]:
            t(x_desc + 40, y, line, size=S_PANEL)
            y -= 11

    # ---------------------------------------------------------------- VAT breakdown and totals
    yb = min(y - 20, 230.0)
    rule = accent if style in ("classic", "banner") else (LIGHT if style == "minimal" else black)
    c.setStrokeColor(rule)
    c.setLineWidth(0.8)
    c.line(L, yb + 14, 300, yb + 14)
    c.line(380.0, yb + 14, R, yb + 14)
    c.setStrokeColor(black)
    t(L, yb, "Total VAT Breakdown", "B", S_PANEL, colour=GREY if style == "minimal" else black)
    yy = yb - 14
    t(L, yy, "Rate", "B", S_SMALL)
    tr(200, yy, "Total (ex VAT)", "B", S_SMALL)
    tr(290, yy, "VAT", "B", S_SMALL)
    for row in d.get("rates") or []:
        yy -= 12
        t(L, yy, row["rate"], size=S_SMALL)
        tr(200, yy, _m(row["net"]), size=S_SMALL)
        tr(290, yy, _m(row["vat"]), size=S_SMALL)
    if not sel.get("vat_no"):
        yy -= 14
        t(L, yy, "Not VAT registered: no VAT is charged.", "I", S_SMALL, colour=GREY)

    lab = 460.0
    yy = yb
    for label, val in (("Labour", d.get("labour", d["net"])), ("Parts", d.get("parts", "0")),
                       ("Sub-Total", d["net"]), ("VAT", d["vat"])):
        tr(lab, yy, label + (" :" if style == "workshop" else ""), "B" if style != "minimal" else "R", S_PANEL,
           colour=GREY if style == "minimal" else black)
        tr(R, yy, _m(val), size=S_PANEL)
        yy -= 14
    yy -= 8
    if style == "modern":
        c.setFillColor(accent)
        c.roundRect(370.0, yy - 12, R - 370.0, 30, 8, stroke=0, fill=1)
        t(382.0, yy - 1, "Total due", "B", S_BODY, colour=white)
        tr(R - 10, yy - 2, _m(d["total"]), "B", S_BODY + 5, colour=white)
        yy -= 6
    elif style == "banner":
        c.setFillColor(accent)
        c.rect(380.0, yy - 7, R - 380.0, 22, stroke=0, fill=1)
        tr(lab, yy, "Total", "B", S_BODY + 1, colour=white)
        tr(R - 6, yy, _m(d["total"]), "B", S_BODY + 1, colour=white)
    else:
        total_colour = accent if style in ("classic", "minimal") else black
        tr(lab, yy, "Total :" if style == "workshop" else "Total", "B", S_BODY + 1)
        tr(R, yy, _m(d["total"]), "B", S_BODY + 3 if style == "minimal" else S_BODY + 1, colour=total_colour)
    if Decimal(d["paid"]) > 0:
        yy -= 18
        tr(lab, yy, "Paid", size=S_PANEL)
        tr(R, yy, f"-{_m(d['paid'])}", size=S_PANEL)
        yy -= 14
        tr(lab, yy, "Balance due", "B", S_PANEL)
        tr(R, yy, _m(d["owed"]), "B", S_PANEL)

    # ---------------------------------------------------------------- footer
    if style != "workshop" and bank:  # the workshop style has them at the top
        t(L, 118, "Pay by bank transfer", "B", S_SMALL)
        t(L, 107, "   ·   ".join([*bank[1:], f"Payment Ref - {d['invoice_no']}"]), size=S_SMALL)
    t(L, 92, "Thank you for your business. Please use the invoice number as the payment reference.",
      "I", S_PANEL, colour=GREY)
    c.setStrokeColor(LIGHT)
    c.line(L, 80, R, 80)
    c.setStrokeColor(black)
    t(L, 66, "Page 1 of 1", "B", S_PANEL)
    t(L + 70, 66, f"Invoice Number:  {d['invoice_no']}", size=S_PANEL)
    legal = " · ".join(x for x in (sel.get("name"), sel.get("address_line"),
                                    f"Registered in England & Wales No. {sel['company_no']}"
                                    if sel.get("company_no") else None) if x)
    t(L, 52, legal[:140], size=S_SMALL, colour=GREY)

    if d.get("sample"):  # a style preview: never to be mistaken for a real invoice
        c.saveState()
        c.setFillColor(Color(0.85, 0.1, 0.1, alpha=0.16))
        c.translate(297, 421)
        c.rotate(35)
        c.setFont(F["B"], 110)
        c.drawCentredString(0, -30, "SAMPLE")
        c.restoreState()

    c.showPage()
    c.save()
