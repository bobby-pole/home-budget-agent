"""Domain service for recurring bills, loan obligations, and multi-budget payment calendar (#300)."""

from __future__ import annotations

import calendar
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import delete
from sqlmodel import Session, col, select

from app.models import (
    Account,
    BillCadence,
    Budget,
    BudgetMember,
    BudgetMode,
    BudgetObligationSummary,
    CalendarObligationItem,
    CalendarObligationsResponse,
    Category,
    LoanObligation,
    ObligationKind,
    ObligationPayment,
    ObligationPaymentRead,
    OccurrenceStatus,
    PayObligationRequest,
    RecurringBill,
    ReviewStatus,
    SourceRecord,
    SourceType,
    Transaction,
    TransactionStatus,
    User,
    resolve_budget_icon,
)
from app.money import quantize_money
from app.reconciliation_service import (
    discover_reconciliation_candidates as run_reconciliation_refresh,
)

ZERO_MONEY = Decimal("0.00")


def require_budget_write_access(session: Session, user: User, budget_id: int) -> None:
    if user.id is None:
        raise HTTPException(status_code=403, detail="Unauthorized")
    membership = session.exec(
        select(BudgetMember).where(
            col(BudgetMember.budget_id) == budget_id,
            col(BudgetMember.user_id) == user.id,
        )
    ).first()
    if not membership or membership.role not in {"owner", "editor"}:
        raise HTTPException(
            status_code=403,
            detail="Write access (owner or editor) is required for this budget",
        )


def validate_budget_refs(
    session: Session,
    *,
    budget_id: int,
    category_id: Optional[int] = None,
    account_id: Optional[int] = None,
) -> None:
    if category_id is not None:
        category = session.get(Category, category_id)
        if not category or (category.budget_id is not None and category.budget_id != budget_id):
            raise HTTPException(
                status_code=400,
                detail="Invalid category_id for target budget",
            )
    if account_id is not None:
        account = session.get(Account, account_id)
        if not account or account.budget_id != budget_id:
            raise HTTPException(
                status_code=400,
                detail="Invalid account_id for target budget",
            )


def compute_due_date(year: int, month: int, due_day: int) -> date:
    last_day = calendar.monthrange(year, month)[1]
    clamped = min(max(due_day, 1), last_day)
    return date(year, month, clamped)


def is_bill_due_in_month(bill: RecurringBill, month: int) -> bool:
    try:
        cadence = BillCadence(bill.cadence)
    except ValueError:
        cadence = BillCadence.MONTHLY

    if cadence == BillCadence.MONTHLY:
        return True
    if cadence == BillCadence.QUARTERLY:
        return (month - bill.start_month) % 3 == 0
    if cadence == BillCadence.YEARLY:
        return month == bill.start_month
    return True


def _resolve_budget_meta(budget: Budget) -> tuple[BudgetMode, str]:
    try:
        mode = BudgetMode(budget.budget_mode)
    except ValueError:
        mode = BudgetMode.FULL
    try:
        icon = resolve_budget_icon(budget.icon, mode)
    except ValueError:
        icon = resolve_budget_icon(None, mode)
    return mode, icon


def _compute_occurrence_status(
    due: date,
    payment: Optional[ObligationPayment],
    today: date,
) -> OccurrenceStatus:
    if payment is not None:
        return OccurrenceStatus.PAID
    if due < today:
        return OccurrenceStatus.OVERDUE
    if due == today:
        return OccurrenceStatus.DUE_TODAY
    return OccurrenceStatus.UPCOMING


def list_calendar_obligations(
    session: Session,
    *,
    user: User,
    year: int,
    month: int,
    budget_id_filter: Optional[int] = None,
    today: Optional[date] = None,
) -> CalendarObligationsResponse:
    if user.id is None:
        raise HTTPException(status_code=401, detail="Invalid user")

    today_date = today or datetime.now(timezone.utc).date()

    memberships = session.exec(
        select(BudgetMember, Budget)
        .join(Budget, col(BudgetMember.budget_id) == Budget.id)
        .where(BudgetMember.user_id == user.id)
    ).all()

    accessible_budgets: dict[int, Budget] = {
        b.id: b for _, b in memberships if b.id is not None
    }

    if budget_id_filter is not None:
        if budget_id_filter not in accessible_budgets:
            raise HTTPException(status_code=403, detail="No access to requested budget")
        target_budget_ids = [budget_id_filter]
    else:
        target_budget_ids = list(accessible_budgets.keys())

    if not target_budget_ids:
        return CalendarObligationsResponse(
            year=year,
            month=month,
            total_planned=ZERO_MONEY,
            total_paid=ZERO_MONEY,
            total_unpaid=ZERO_MONEY,
            items=[],
            by_budget=[],
        )

    bills = session.exec(
        select(RecurringBill).where(
            col(RecurringBill.budget_id).in_(target_budget_ids),
            col(RecurringBill.is_active) == True,  # noqa: E712
        )
    ).all()

    loans = session.exec(
        select(LoanObligation).where(
            col(LoanObligation.budget_id).in_(target_budget_ids),
            col(LoanObligation.is_active) == True,  # noqa: E712
        )
    ).all()

    payments = session.exec(
        select(ObligationPayment).where(
            col(ObligationPayment.budget_id).in_(target_budget_ids),
            col(ObligationPayment.year) == year,
            col(ObligationPayment.month) == month,
        )
    ).all()

    bill_payments = {
        p.recurring_bill_id: p for p in payments if p.recurring_bill_id is not None
    }
    loan_payments = {
        p.loan_obligation_id: p for p in payments if p.loan_obligation_id is not None
    }

    items: list[CalendarObligationItem] = []
    total_planned = ZERO_MONEY
    total_paid = ZERO_MONEY
    total_unpaid = ZERO_MONEY

    budget_unpaid_counts: dict[int, int] = {bid: 0 for bid in target_budget_ids}
    budget_unpaid_totals: dict[int, Decimal] = {bid: ZERO_MONEY for bid in target_budget_ids}

    for bill in bills:
        if bill.id is None or not is_bill_due_in_month(bill, month):
            continue
        budget = accessible_budgets[bill.budget_id]
        mode, icon = _resolve_budget_meta(budget)
        due = compute_due_date(year, month, bill.due_day)
        payment = bill_payments.get(bill.id)
        status = _compute_occurrence_status(due, payment, today_date)

        planned = quantize_money(bill.amount)
        paid_amt = quantize_money(payment.paid_amount) if payment else None

        total_planned = quantize_money(total_planned + planned)
        if payment is not None and paid_amt is not None:
            total_paid = quantize_money(total_paid + paid_amt)
        else:
            total_unpaid = quantize_money(total_unpaid + planned)
            budget_unpaid_counts[bill.budget_id] += 1
            budget_unpaid_totals[bill.budget_id] = quantize_money(
                budget_unpaid_totals[bill.budget_id] + planned
            )

        items.append(
            CalendarObligationItem(
                kind=ObligationKind.BILL,
                source_id=bill.id,
                budget_id=bill.budget_id,
                budget_name=budget.name,
                budget_mode=mode,
                budget_icon=icon,
                name=bill.name,
                payee=bill.payee,
                due_date=due.isoformat(),
                planned_amount=planned,
                paid_amount=paid_amt,
                is_estimated=bill.is_estimated,
                status=status,
                payment_id=payment.id if payment else None,
                linked_transaction_id=payment.linked_transaction_id if payment else None,
                iban=bill.iban,
                transfer_title=bill.transfer_title,
                bank_url=bill.bank_url,
                category_id=bill.category_id,
                account_id=bill.account_id,
            )
        )

    for loan in loans:
        if loan.id is None:
            continue
        budget = accessible_budgets[loan.budget_id]
        mode, icon = _resolve_budget_meta(budget)
        due = compute_due_date(year, month, loan.due_day)
        payment = loan_payments.get(loan.id)
        status = _compute_occurrence_status(due, payment, today_date)

        planned = quantize_money(loan.monthly_installment)
        paid_amt = quantize_money(payment.paid_amount) if payment else None

        total_planned = quantize_money(total_planned + planned)
        if payment is not None and paid_amt is not None:
            total_paid = quantize_money(total_paid + paid_amt)
        else:
            total_unpaid = quantize_money(total_unpaid + planned)
            budget_unpaid_counts[loan.budget_id] += 1
            budget_unpaid_totals[loan.budget_id] = quantize_money(
                budget_unpaid_totals[loan.budget_id] + planned
            )

        items.append(
            CalendarObligationItem(
                kind=ObligationKind.LOAN,
                source_id=loan.id,
                budget_id=loan.budget_id,
                budget_name=budget.name,
                budget_mode=mode,
                budget_icon=icon,
                name=loan.name,
                payee=loan.creditor,
                due_date=due.isoformat(),
                planned_amount=planned,
                paid_amount=paid_amt,
                is_estimated=False,
                status=status,
                payment_id=payment.id if payment else None,
                linked_transaction_id=payment.linked_transaction_id if payment else None,
                iban=loan.iban,
                transfer_title=loan.transfer_title,
                bank_url=loan.bank_url,
                category_id=loan.category_id,
                account_id=loan.account_id,
            )
        )

    items.sort(key=lambda i: (i.due_date, i.status == OccurrenceStatus.PAID, i.name.lower()))

    by_budget: list[BudgetObligationSummary] = []
    for bid in target_budget_ids:
        b = accessible_budgets[bid]
        mode, icon = _resolve_budget_meta(b)
        by_budget.append(
            BudgetObligationSummary(
                budget_id=bid,
                budget_name=b.name,
                budget_mode=mode,
                budget_icon=icon,
                unpaid_count=budget_unpaid_counts[bid],
                unpaid_total=budget_unpaid_totals[bid],
            )
        )

    return CalendarObligationsResponse(
        year=year,
        month=month,
        total_planned=total_planned,
        total_paid=total_paid,
        total_unpaid=total_unpaid,
        items=items,
        by_budget=by_budget,
    )


def pay_obligation(
    session: Session,
    *,
    current_user: User,
    request: PayObligationRequest,
) -> ObligationPaymentRead:
    if request.kind == ObligationKind.BILL:
        bill = session.get(RecurringBill, request.source_id)
        if not bill:
            raise HTTPException(status_code=404, detail="Recurring bill not found")
        require_budget_write_access(session, current_user, bill.budget_id)

        budget_id = bill.budget_id
        planned_amount = quantize_money(bill.amount)
        due = compute_due_date(request.year, request.month, bill.due_day)
        merchant_name = bill.name
        category_id = bill.category_id
        account_id = request.account_id if request.account_id is not None else bill.account_id
        note = bill.transfer_title or bill.payee
        existing = session.exec(
            select(ObligationPayment).where(
                col(ObligationPayment.recurring_bill_id) == bill.id,
                col(ObligationPayment.year) == request.year,
                col(ObligationPayment.month) == request.month,
            )
        ).first()
        loan: Optional[LoanObligation] = None
    else:
        loan = session.get(LoanObligation, request.source_id)
        if not loan:
            raise HTTPException(status_code=404, detail="Loan obligation not found")
        require_budget_write_access(session, current_user, loan.budget_id)

        budget_id = loan.budget_id
        planned_amount = quantize_money(loan.monthly_installment)
        due = compute_due_date(request.year, request.month, loan.due_day)
        merchant_name = loan.name
        category_id = loan.category_id
        account_id = request.account_id if request.account_id is not None else loan.account_id
        note = loan.transfer_title or loan.creditor
        existing = session.exec(
            select(ObligationPayment).where(
                col(ObligationPayment.loan_obligation_id) == loan.id,
                col(ObligationPayment.year) == request.year,
                col(ObligationPayment.month) == request.month,
            )
        ).first()
        bill = None

    actual_amount = (
        quantize_money(request.paid_amount)
        if request.paid_amount is not None
        else planned_amount
    )
    if actual_amount <= ZERO_MONEY:
        raise HTTPException(status_code=422, detail="Paid amount must be greater than zero")

    validate_budget_refs(
        session,
        budget_id=budget_id,
        category_id=category_id,
        account_id=account_id,
    )

    if existing is not None:
        # Idempotent update if user edits actual paid amount for an already-paid occurrence
        if existing.paid_amount != actual_amount:
            existing.paid_amount = actual_amount
            if existing.linked_transaction_id is not None:
                linked_tx = session.get(Transaction, existing.linked_transaction_id)
                if linked_tx is not None:
                    linked_tx.total_amount = actual_amount
                    session.add(linked_tx)
            session.add(existing)
            session.commit()
            session.refresh(existing)
        return _serialize_payment(existing)

    now_utc = datetime.now(timezone.utc)
    tx = Transaction(
        budget_id=budget_id,
        uploaded_by=current_user.id,
        merchant_name=merchant_name,
        date=now_utc,
        total_amount=actual_amount,
        currency="PLN",
        type="expense",
        category_id=category_id,
        account_id=account_id,
        status=TransactionStatus.UNCLEARED,
        review_status=ReviewStatus.APPROVED,
        is_manual=True,
        note=note,
    )
    session.add(tx)
    session.flush()

    if tx.id is not None:
        ext_id = f"{request.kind.value}:{request.source_id}:{request.year:04d}-{request.month:02d}"
        session.add(
            SourceRecord(
                budget_id=budget_id,
                transaction_id=tx.id,
                source_type=SourceType.MANUAL,
                provider="obligation_payment",
                external_id=ext_id,
                acquired_at=now_utc,
            )
        )

    payment = ObligationPayment(
        budget_id=budget_id,
        kind=request.kind.value,
        recurring_bill_id=bill.id if bill is not None else None,
        loan_obligation_id=loan.id if loan is not None else None,
        year=request.year,
        month=request.month,
        due_date=due.isoformat(),
        planned_amount=planned_amount,
        paid_amount=actual_amount,
        paid_at=now_utc,
        linked_transaction_id=tx.id,
    )
    session.add(payment)

    if loan is not None and loan.remaining_installments is not None and loan.remaining_installments > 0:
        loan.remaining_installments -= 1
        session.add(loan)

    session.commit()
    session.refresh(payment)
    result = _serialize_payment(payment)

    # Trigger Safe Reconciliation candidate discovery so matching bank CSV transfers pair cleanly
    try:
        run_reconciliation_refresh(session, budget_id=budget_id, commit=True)
    except Exception:
        session.rollback()

    return result


def unpay_obligation(
    session: Session,
    *,
    current_user: User,
    payment_id: int,
) -> None:
    payment = session.get(ObligationPayment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Obligation payment not found")
    require_budget_write_access(session, current_user, payment.budget_id)

    if payment.loan_obligation_id is not None:
        loan = session.get(LoanObligation, payment.loan_obligation_id)
        if loan is not None and loan.remaining_installments is not None:
            if loan.total_installments is None or loan.remaining_installments < loan.total_installments:
                loan.remaining_installments += 1
                session.add(loan)

    linked_tx_id = payment.linked_transaction_id
    session.delete(payment)
    session.flush()

    if linked_tx_id is not None:
        tx = session.get(Transaction, linked_tx_id)
        if tx is not None and tx.reconciled_into_id is None:
            session.exec(
                delete(SourceRecord).where(col(SourceRecord.transaction_id) == linked_tx_id)
            )
            session.delete(tx)

    session.commit()


def cleanup_obligations_for_budget(session: Session, *, budget_id: int) -> None:
    session.exec(
        delete(ObligationPayment).where(col(ObligationPayment.budget_id) == budget_id)
    )
    session.exec(
        delete(RecurringBill).where(col(RecurringBill.budget_id) == budget_id)
    )
    session.exec(
        delete(LoanObligation).where(col(LoanObligation.budget_id) == budget_id)
    )


def _serialize_payment(payment: ObligationPayment) -> ObligationPaymentRead:
    source_id = (
        payment.recurring_bill_id
        if payment.recurring_bill_id is not None
        else (payment.loan_obligation_id or 0)
    )
    return ObligationPaymentRead(
        id=payment.id or 0,
        budget_id=payment.budget_id,
        kind=ObligationKind(payment.kind),
        source_id=source_id,
        year=payment.year,
        month=payment.month,
        due_date=payment.due_date,
        planned_amount=quantize_money(payment.planned_amount),
        paid_amount=quantize_money(payment.paid_amount),
        paid_at=payment.paid_at,
        linked_transaction_id=payment.linked_transaction_id,
    )
