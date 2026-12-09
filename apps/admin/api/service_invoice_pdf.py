"""Service and MOT invoice PDF: A4, laid out like a workshop invoice (company and bank details at
the top, Invoice To and the invoice panel, a Vehicle Details bar, Work Carried Out, then the VAT
breakdown beside Labour / Parts / Sub-total / VAT / Total). Fonts and navy come from the car sales
invoice. `d` comes from service_invoices.document."""
from decimal import Decimal
from pathlib import Path

from reportlab.lib.colors import Color, black
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas

from invoice_pdf import NAVY, S_BODY, S_PANEL, S_SMALL, _fonts, money

GREY = Color(0.42, 0.45, 0.5)
LIGHT = Color(0.94, 0.95, 0.97)
BAR = Color(0.88, 0.9, 0.93)
L, R = 48.0, 547.0  # left and right edges of the content


def _m(v) -> str:
    return money(float(Decimal(str(v))))


def _nett(it) -> Decimal:
    """A line's price each before VAT (prices are stored as the customer pays them)."""
    p = Decimal(it["price"])
    return p * 5 / 6 if it.get("vat") else p


def build(d: dict, out, logo=None) -> None:
    F, SCALE = _fonts()
    c = canvas.Canvas(out, pagesize=A4)
    c.setTitle(f"Invoice {d['invoice_no']} {d['reg']}".strip())
    c.setAuthor(d["seller"]["name"])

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

    def bar(y, title):
        """A boxed heading across the page, like 'Vehicle Details'."""
        c.setFillColor(BAR)
        c.setStrokeColor(NAVY)
        c.setLineWidth(0.8)
        c.rect(L, y - 5, R - L, 17, stroke=1, fill=1)
        c.setFillColor(black)
        c.setStrokeColor(black)
        t(L + 6, y, title, "B", S_BODY)

    sel = d["seller"]
    # ---- top left: logo, address, VAT number ----
    logo = Path(logo) if logo else None
    if logo and logo.exists():
        c.drawImage(str(logo), L, 752.0, width=96.0, height=52.5, mask="auto")
        y = 740.0
    else:
        t(L, 780, sel["name"], "B", 15)
        y = 764.0
    for line in (d.get("seller_address") or [])[:5]:
        t(L, y, line, size=S_PANEL)
        y -= 11
    if sel.get("vat_no"):
        y -= 6
        t(L, y, f"VAT No. {sel['vat_no']}", size=S_PANEL)
    top_left_end = y

    # ---- top right: contact and bank details ----
    y = 790.0
    for line in (sel.get("email"), sel.get("phone")):
        if line:
            tr(R, y, line, size=S_PANEL)
            y -= 12
    if sel.get("sort_code") or sel.get("account_no"):
        y -= 8
        tr(R, y, "Bank Details:", "B", S_SMALL)
        for line in (f"Account Name - {sel['name']}", f"Sort Code - {sel.get('sort_code', '')}",
                     f"Account No - {sel.get('account_no', '')}"):
            y -= 10
            tr(R, y, line, size=S_SMALL)

    # ---- invoice to, and the invoice panel ----
    y = min(top_left_end, y) - 34
    t(L, y, "Invoice To Name & Address", "B", S_PANEL)
    lines = [d["customer_name"], *d.get("customer_address", [])][:5]
    yy = y - 13
    for line in lines:
        t(L, yy, str(line).upper(), size=S_PANEL)
        yy -= 11
    for line in (d.get("customer_phone"), d.get("customer_email")):
        if line:
            t(L, yy, line, size=S_PANEL)
            yy -= 11
    left_end = yy

    px, vx = 360.0, 440.0
    tr(R, y + 18, f"{d['kind_label'].upper()} INVOICE", "B", 13, colour=NAVY)
    t(px, y, "Invoice:", "B", S_BODY + 1)
    t(vx, y, d["invoice_no"], "B", S_BODY + 1)
    yy = y - 14
    for label, val in (("Invoice Date:", d["invoice_date_uk"]), ("Customer Ref:", d.get("customer_ref")),
                       ("Jobsheet No:", d.get("job_no"))):
        t(px, yy, label, "B", S_PANEL)
        t(vx, yy, val or "-", size=S_PANEL)
        yy -= 12
    y = min(left_end, yy) - 18

    # ---- vehicle details ----
    bar(y, "Vehicle Details")
    y -= 20
    t(L + 6, y, "Reg:", "B", S_PANEL)
    t(L + 50, y, d.get("reg") or "-", size=S_PANEL)
    t(250, y, "Chassis No:", "B", S_PANEL)
    t(305, y, d.get("vin") or "-", size=S_PANEL)
    t(440, y, "Mileage:", "B", S_PANEL)
    tr(R - 6, y, f"{d['mileage']} miles" if d.get("mileage") else "-", size=S_PANEL)
    y -= 13
    t(L + 6, y, "Vehicle:", "B", S_PANEL)
    t(L + 50, y, (d.get("make_model") or "-")[:34], size=S_PANEL)
    t(250, y, "Engine No:", "B", S_PANEL)
    t(305, y, d.get("engine_no") or "-", size=S_PANEL)
    y -= 26

    # ---- work carried out ----
    bar(y, "Work Carried Out")
    y -= 22
    x_desc, x_type, x_qty, x_price, x_vat, x_amt = L + 6, 330.0, 385.0, 445.0, 490.0, R - 6
    t(x_desc, y, "Description", "B", S_PANEL)
    t(x_type, y, "Type", "B", S_PANEL)
    tr(x_qty, y, "Qty", "B", S_PANEL)
    tr(x_price, y, "Price", "B", S_PANEL)
    tr(x_vat, y, "VAT", "B", S_PANEL)
    tr(x_amt, y, "Total Nett", "B", S_PANEL)
    y -= 16
    for it in d["items"]:
        qty = Decimal(it["qty"])
        desc = simpleSplit(it["desc"], F["R"], S_PANEL, (x_type - 12 - x_desc) / SCALE) or [""]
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

    if d.get("notes"):
        y -= 2
        t(x_desc, y, "Notes:", "B", S_PANEL)
        wrapped = [w for part in d["notes"].splitlines()
                   for w in (simpleSplit(part, F["R"], S_PANEL, 420 / SCALE) or [""])]
        for line in wrapped[:8]:
            t(x_desc + 40, y, line, size=S_PANEL)
            y -= 11

    # ---- bottom: VAT breakdown and totals (a fixed place, as on a workshop invoice) ----
    yb = min(y - 20, 230.0)
    c.setLineWidth(0.8)
    c.line(L, yb + 14, 300, yb + 14)
    c.line(lx_line := 380.0, yb + 14, R, yb + 14)
    t(L, yb, "Total VAT Breakdown", "B", S_PANEL)
    yy = yb - 14
    t(L, yy, "Rate", "B", S_SMALL)
    tr(200, yy, "Total (ex VAT)", "B", S_SMALL)
    tr(290, yy, "VAT", "B", S_SMALL)
    for row in d.get("rates") or []:
        yy -= 12
        t(L, yy, row["rate"], size=S_SMALL)
        tr(200, yy, _m(row["net"]), size=S_SMALL)
        tr(290, yy, _m(row["vat"]), size=S_SMALL)

    lab = lx_line + 80
    yy = yb
    for label, val in (("Labour :", d.get("labour", d["net"])), ("Parts :", d.get("parts", "0")),
                       ("Sub-Total :", d["net"]), ("VAT :", d["vat"])):
        tr(lab, yy, label, "B", S_PANEL)
        tr(R, yy, _m(val), size=S_PANEL)
        yy -= 14
    yy -= 8
    tr(lab, yy, "Total :", "B", S_BODY + 1)
    tr(R, yy, _m(d["total"]), "B", S_BODY + 1)
    if Decimal(d["paid"]) > 0:
        yy -= 16
        tr(lab, yy, "Paid :", size=S_PANEL)
        tr(R, yy, f"-{_m(d['paid'])}", size=S_PANEL)
        yy -= 14
        tr(lab, yy, "Balance due :", "B", S_PANEL)
        tr(R, yy, _m(d["owed"]), "B", S_PANEL)

    # ---- footer ----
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

    c.showPage()
    c.save()
