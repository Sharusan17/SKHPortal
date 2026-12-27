"""What a user (staff) sign-in may do: all of the Dealer side straight away, never the accounts.

Run from apps/admin/api with: python -m pytest test_users.py -q
"""
import pytest

import users

USER = {"role": "user"}
ON = {k: True for k in users.PERMISSIONS}

DEALER = [  # (method, path, the area that switches it off)
    ("POST", "/api/cars", "stock"), ("PATCH", "/api/cars/3", "stock"), ("PUT", "/api/cars", "stock"),
    ("POST", "/api/cars/3/sale", "stock"), ("POST", "/api/cars/3/check", "stock"),
    ("PUT", "/api/cars/3/vehicle-details", "stock"),
    ("POST", "/api/cars/3/documents", "documents"), ("DELETE", "/api/documents/3", "documents"),
    ("POST", "/api/invoices", "invoices"), ("PUT", "/api/invoices/3", "invoices"),
    ("POST", "/api/invoices/3/void", "invoices"), ("POST", "/api/invoices/3/refunds", "invoices"),
    ("POST", "/api/invoices/3/credit-notes", "invoices"), ("DELETE", "/api/payments/3", "invoices"),
    ("POST", "/api/dealer/buy", "dealer"), ("DELETE", "/api/dealer/buy/3", "dealer"),
    ("PATCH", "/api/dealer/deliveries/3", "dealer"), ("POST", "/api/dealer/listings/3/publish", "dealer"),
    ("PUT", "/api/dealer/website/settings", "dealer"), ("DELETE", "/api/business-profiles/2", "dealer"),
    ("DELETE", "/api/business-profiles/2/logo", "dealer"),
]


@pytest.mark.parametrize("method, path, area", DEALER)
def test_dealer_changes_save_straight_away_unless_switched_off(method, path, area):
    assert users.decide(USER, method, path, ON) == ("allow", "")
    assert users.decide(USER, method, path, {**ON, area: False})[0] == "deny"


@pytest.mark.parametrize("method, path, area", [
    ("POST", "/api/expenses", "expenses"), ("PATCH", "/api/expenses/3", "expenses"),
    ("DELETE", "/api/expenses/3", "expenses"), ("POST", "/api/transactions/3/receipts", "documents"),
    ("DELETE", "/api/receipts/3", "documents")])
def test_expenses_still_wait_for_an_admin(method, path, area):
    assert users.decide(USER, method, path, ON) == ("queue", area)
    assert users.decide(USER, method, path, {**ON, area: False})[0] == "deny"


@pytest.mark.parametrize("method, path", [
    ("GET", "/api/transactions"), ("PATCH", "/api/transactions"), ("POST", "/api/transactions/3/link"),
    ("POST", "/api/transactions/3/pay-invoice"), ("POST", "/api/import"), ("GET", "/api/reconciliation"),
    ("GET", "/api/return"), ("POST", "/api/filing"), ("DELETE", "/api/filing"), ("GET", "/api/backup.zip"),
    ("GET", "/api/export/quarter.csv"), ("PUT", "/api/business"), ("POST", "/api/logo"), ("PUT", "/api/owner"),
    ("GET", "/api/rules"), ("PUT", "/api/rules"), ("GET", "/api/users"), ("POST", "/api/users"),
    ("PUT", "/api/settings/permissions"), ("POST", "/api/approvals/3/approve"),
    ("GET", "/api/investments"), ("PUT", "/api/investments/capital"), ("POST", "/api/cars/3/purchase-payment"),
    ("GET", "/api/service-invoices/bank-links"), ("POST", "/api/service-invoices/3/bank/4")])
def test_the_accounts_stay_with_admins(method, path):
    assert users.decide(USER, method, path, ON)[0] == "deny"
