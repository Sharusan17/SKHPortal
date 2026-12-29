"""Emails written to a customer in the admin, sent through Resend (https://resend.com).

Needs two variables on the admin service, the same ones the website's backend has:
  RESEND_API_KEY
  ALERT_FROM       who ACE's emails come from, on a domain verified in Resend. SKH_ALERT_FROM is SKH's: without it
                   SKH can't send, rather than writing to its customers from ACE's address.
Without them nothing is sent, and the customer page opens the person's own email app instead.
"""
from __future__ import annotations

import os
import re

import requests

import email_signature
import site_settings

EMAIL = re.compile(r"[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+")
FROM = {"ace": "ALERT_FROM", "skh": "SKH_ALERT_FROM"}


def _key() -> str:
    return os.environ.get("RESEND_API_KEY", "").strip()


def _sender(conn) -> str:
    return os.environ.get(FROM.get(conn.biz.key, ""), "").strip()


def ready(conn) -> bool:
    return bool(_key() and _sender(conn))


def reply_to(conn) -> str:
    """Where a customer's answer goes: the contact email on the Website page."""
    email = str(site_settings.current(conn).get("email") or "").strip()
    return email if EMAIL.fullmatch(email) else ""


def send(conn, to: str, subject: str, body: str, once: str = "", who: dict | None = None) -> None:
    """Send one email, or raise ValueError saying why not. `once`: the same code is never sent twice. `who` is writing
    it: at ACE their signature is put under it."""
    if not ready(conn):
        raise ValueError("Sending email isn't set up yet.")
    if not EMAIL.fullmatch(to):
        raise ValueError("That email address doesn't look right. Check it under Contact details.")
    mail = {"from": _sender(conn), "to": [to], "subject": subject, "text": body}
    if who and email_signature.used_by(conn.biz):
        mail |= email_signature.dress(conn, who, body)
    answer = reply_to(conn)
    if answer:
        mail["reply_to"] = answer
    headers = {"Authorization": f"Bearer {_key()}"}
    if once:
        headers["Idempotency-Key"] = once
    url = os.environ.get("RESEND_API_URL", "").strip() or "https://api.resend.com/emails"
    try:
        r = requests.post(url, json=mail, headers=headers, timeout=10)
    except requests.RequestException:
        raise ValueError("Couldn't reach the email service, so we can't tell if it sent. Press Send again: "
                         "they won't get it twice.") from None
    if r.status_code >= 300:
        try:
            why = str(r.json().get("message") or "")
        except (ValueError, AttributeError):
            why = ""
        print(f"Customer email refused: {r.status_code} {why[:200]}", flush=True)
        if r.status_code in (401, 403):
            raise ValueError("The email service refused it. Check the Resend key and sender address on Railway.")
        raise ValueError("The email service didn't accept it, so nothing was sent. Try again in a minute.")
