"""Reading a Barclays statement PDF: only the table counts, never the box beside it, "Continued" or the page
number. The statement here is made up."""
from __future__ import annotations

import io

from reportlab.pdfgen import canvas

import bank_pdf
import core

MAPPING = {"date": "Date", "description": "Description", "paid_in": "Paid in", "paid_out": "Paid out"}


def _statement(side: list[tuple[float, str, str]] = ()) -> bytes:
    """One page laid out like Barclays': `side` is what the box on the right says, as (height, label, figure)."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(595, 842))
    c.setFont("Helvetica", 8)

    def put(x, top, words, right=False):
        (c.drawRightString if right else c.drawString)(x, 842 - top, words)

    put(441, 120, "Issued on 21 December 2026")
    for x, words in ((58, "Date"), (90, "Description")):
        put(x, 328, words)
    for x, words in ((302, "Money out £"), (363, "Money in £"), (424, "Balance £")):
        put(x, 328, words, right=True)
    put(57, 346, "21 Nov"), put(89, 346, "Start Balance"), put(425, 346, "1,000.00", right=True)
    lines = [(364, "23 Nov", ["On-Line Banking Bill Payment to", "Sample Garage", "Ref: Return"], "1.20", ""),
             (401, "24 Nov", ["Direct Credit From Example", "Limited", "Ref: AB12Cde"], "", "17,500.00"),
             (438, "", ["Card Payment to Demo Ltd"], "350.00", "")]
    for top, day, words, out, into in lines:
        put(57, top, day)
        for i, w in enumerate(words):
            put(107, top + 11 * i, w)
        put(303, top, out, right=True), put(364, top, into, right=True), put(425, top, "900.00", right=True)
    put(385, 452, "Continued")
    put(57, 480, "Sample Bank PLC. Registered in England."), put(546, 462, "Page 1")
    for top, label, figure in side:
        put(441, top, label), put(575, top, figure, right=True)
    c.save()
    return buf.getvalue()


SIDE = [(364, "Commission charges £8.50", ""), (375, "Interest paid £0.00", ""), (386, "Money in", "£31,000.00"),
        (401, "Your deposit is eligible for protection", ""), (412, "by the Financial Services", "")]
WANT = [["2026-11-23", "On-Line Banking Bill Payment to Sample Garage Ref: Return", "1.20", ""],
        ["2026-11-24", "Direct Credit From Example Limited Ref: AB12Cde", "", "17500.00"],
        ["2026-11-24", "Card Payment to Demo Ltd", "350.00", ""]]


def _keys(df) -> list[str]:
    return [r["key"] for r in core.statement_rows(df, MAPPING, "Barclays")[0]]


def test_only_the_table_is_read():
    assert bank_pdf.read_statement(_statement()).values.tolist() == WANT
    assert bank_pdf.read_statement(_statement(SIDE)).values.tolist() == WANT


def test_the_box_beside_the_table_cannot_hide_a_payment():
    df = bank_pdf.read_statement(_statement([(364, "End balance", "£7,088.81"), (438, "Start balance", "£1.00")]))
    assert df.values.tolist() == WANT


def test_a_line_imported_before_is_still_recognised():
    """Its key comes from the description as it used to read, with the box's words in it."""
    df = bank_pdf.read_statement(_statement(SIDE))
    old = df.copy()
    old.attrs = {}
    old["Description"] = df.attrs["key_descriptions"]
    assert "Commission charges" in old["Description"][0] and "deposit" in old["Description"][1]
    assert _keys(df) == _keys(old)


def test_a_tidy_statement_keeps_its_keys():
    df = bank_pdf.read_statement(_statement())
    assert df.attrs["key_descriptions"][0] == WANT[0][1]
