"""Service and MOT invoice PDF: A4, in the look of the car sales invoice (logo, Aptos, navy panel,
bank details in the footer). `d` comes from service_invoices.document."""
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


def _m(v) -> str:
    return money(float(Decimal(str(v))))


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

    sel = d["seller"]
    # ---- header ----
    logo = Path(logo) if logo else None
    if logo and logo.exists():
        c.drawImage(str(logo), 53.0, 757.7, width=96.0, height=52.5, mask="auto")
    else:
        t(53.0, 780, sel["name"], "B", 14)
    tr(572.3, 770.9, sel.get("phone", ""), size=S_PANEL)
    tr(572.3, 759.8, sel.get("email", ""), size=S_PANEL)

    title = f"{d['kind_label'].upper()} INVOICE"
    t(53.0, 728, title, "B", 16)

    # ---- invoice to ----
    t(53.0, 700, "INVOICE TO", "B")
    lines = [d["customer_name"], *d.get("customer_address", [])][:5]
    for i, line in enumerate(lines):
        t(53.0, 686 - i * 11, line, size=S_PANEL)
    y = 686 - len(lines) * 11 - 4
    for extra in (d.get("customer_phone"), d.get("customer_email")):
        if extra:
            t(53.0, y, extra, size=S_PANEL)
            y -= 11

    # ---- right panel: invoice and car ----
    c.setStrokeColor(NAVY)
    c.setLineWidth(1)
    c.rect(350.0, 590.0, 239.3, 125.0)
    c.setStrokeColor(black)
    rows = [("Invoice No", d["invoice_no"]), ("Invoice Date", d["invoice_date_uk"]),
            ("VAT Number", sel.get("vat_no") or "-"), ("Reg No", d.get("reg") or "-"),
            ("Make and Model", d.get("make_model") or "-"), ("Mileage", d.get("mileage") or "-")]
    for i, (label, val) in enumerate(rows):
        yy = 698 - i * 18.5
        t(360.0, yy, label, size=S_PANEL)
        tr(580.0, yy, str(val)[:34], "B" if i == 0 else "R", S_PANEL)

    # ---- lines ----
    top = 560.0
    x_desc, x_qty, x_price, x_vat, x_amt = 60.0, 360.0, 440.0, 500.0, 580.0
    c.setFillColor(LIGHT)
    c.rect(51.0, top - 6, 538.3, 20, stroke=0, fill=1)
    c.setFillColor(black)
    t(x_desc, top, "Description", "B", S_PANEL)
    tr(x_qty, top, "Qty", "B", S_PANEL)
    tr(x_price, top, "Price", "B", S_PANEL)
    tr(x_vat, top, "VAT", "B", S_PANEL)
    tr(x_amt, top, "Amount", "B", S_PANEL)
    y = top - 22
    for it in d["items"]:
        qty, price = Decimal(it["qty"]), Decimal(it["price"])
        desc = simpleSplit(it["desc"], F["R"], S_PANEL, (x_qty - 40 - x_desc) / SCALE) or [""]
        t(x_desc, y, desc[0], size=S_PANEL)
        tr(x_qty, y, it["qty"], size=S_PANEL)
        tr(x_price, y, _m(price), size=S_PANEL)
        tr(x_vat, y, "20%" if it.get("vat") else "No VAT", size=S_PANEL, colour=black if it.get("vat") else GREY)
        tr(x_amt, y, _m(qty * price), size=S_PANEL)
        for more in desc[1:2]:
            y -= 12
            t(x_desc, y, more, size=S_PANEL)
        y -= 18
        c.setStrokeColor(LIGHT)
        c.setLineWidth(0.6)
        c.line(51.0, y + 11, 589.3, y + 11)
        c.setStrokeColor(black)

    # ---- totals ----
    y -= 6
    for label, val, bold in (("Before VAT", d["net"], False), ("VAT at 20%", d["vat"], False),
                             ("Total", d["total"], True)):
        t(400.0, y, label, "B" if bold else "R", S_BODY if bold else S_PANEL)
        tr(x_amt, y, _m(val), "B" if bold else "R", S_BODY if bold else S_PANEL)
        y -= 16 if not bold else 18
    if Decimal(d["paid"]) > 0:
        t(400.0, y, "Paid", size=S_PANEL)
        tr(x_amt, y, f"-{_m(d['paid'])}", size=S_PANEL)
        y -= 16
        t(400.0, y, "Balance due", "B")
        tr(x_amt, y, _m(d["owed"]), "B")
        y -= 18
    c.setLineWidth(1)
    c.line(400.0, y + 8, 589.3, y + 8)

    if any(not it.get("vat") for it in d["items"]):
        t(60.0, y, "Lines marked No VAT have no VAT charged on them (for example the MOT test fee).",
          size=S_SMALL, colour=GREY)
        y -= 12

    # ---- notes ----
    if d.get("notes"):
        y -= 10
        t(60.0, y, "Notes", "B", S_PANEL)
        for line in simpleSplit(d["notes"], F["R"], S_PANEL, 480 / SCALE)[:6]:
            y -= 12
            t(60.0, y, line, size=S_PANEL)

    if y > 140:
        t(60.0, 120, "Thank you for your business.", "I", S_PANEL)

    # ---- footer: payee + bank, as on the car invoice ----
    s = S_SMALL
    t(48.5, 55.4, (sel["name"] or "").upper(), size=s)
    for yy, label, val in ((44.1, "Sort Code", sel.get("sort_code", "")),
                           (32.9, "Account Number", sel.get("account_no", "")),
                           (21.6, "Payment Ref", d["invoice_no"])):
        t(48.5, yy, label, "I", s)
        t(48.5 + width(label + " ", "I", s), yy, val, size=s)
    legal = [x for x in (sel.get("address_line"),
                         f"Registered in England & Wales No. {sel['company_no']}" if sel.get("company_no") else None)
             if x]
    for i, line in enumerate(legal):
        t(200.0, 55.4 - i * 11.2, line, size=s)

    c.showPage()
    c.save()
