import csv
import json
import random
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import matplotlib
import pymupdf
from fpdf import FPDF
from PIL import Image, ImageFilter

DATA_DIR = Path("experiments/data")
FONT_REGULAR = Path(matplotlib.get_data_path()) / "fonts/ttf/DejaVuSans.ttf"
FONT_BOLD = Path(matplotlib.get_data_path()) / "fonts/ttf/DejaVuSans-Bold.ttf"

# Канонический справочник категорий (соответствует категориям Flowly)
FLOWLY_CATEGORIES = [
    {"id": 1, "name": "Продукты питания", "type": "EXPENSE", "parentName": "Еда"},
    {"id": 2, "name": "Рестораны и кафе", "type": "EXPENSE", "parentName": "Еда"},
    {"id": 3, "name": "Фастфуд", "type": "EXPENSE", "parentName": "Еда"},
    {"id": 4, "name": "Кофейни", "type": "EXPENSE", "parentName": "Еда"},
    {"id": 5, "name": "Транспорт", "type": "EXPENSE", "parentName": None},
    {"id": 6, "name": "Такси", "type": "EXPENSE", "parentName": "Транспорт"},
    {"id": 7, "name": "Топливо", "type": "EXPENSE", "parentName": "Автомобиль"},
    {"id": 8, "name": "Медикаменты", "type": "EXPENSE", "parentName": "Здоровье"},
    {"id": 9, "name": "Медицина", "type": "EXPENSE", "parentName": "Здоровье"},
    {"id": 10, "name": "Одежда и покупки", "type": "EXPENSE", "parentName": None},
    {"id": 11, "name": "Связь и интернет", "type": "EXPENSE", "parentName": None},
    {"id": 12, "name": "Комиссии и услуги", "type": "EXPENSE", "parentName": None},
    {"id": 13, "name": "Развлечения", "type": "EXPENSE", "parentName": None},
    {"id": 14, "name": "Пополнение счёта", "type": "INCOME", "parentName": None},
    {"id": 15, "name": "Кэшбэк и бонусы", "type": "INCOME", "parentName": None},
    {"id": 16, "name": "Переводы входящие", "type": "INCOME", "parentName": None},
    {"id": 17, "name": "Возвраты", "type": "INCOME", "parentName": None},
    {"id": 18, "name": "Подработка", "type": "INCOME", "parentName": None},
]

SYNTHETIC_CLIENTS = [
    ("ИВАНОВ ПЕТР СЕРГЕЕВИЧ", "MP1045821", "3120495A012PB4", "г. Минск, ул. Независимости, д. 44, кв. 12"),
    ("СОКОЛОВА АННА ДМИТРИЕВНА", "KB2984102", "4210898A005PB1", "г. Гродно, ул. Советская, д. 18, кв. 7"),
    ("КОВАЛЕВ МАКСИМ АНДРЕЕВИЧ", "MC8831204", "3051197A019PB7", "г. Брест, ул. Московская, д. 102, кв. 54"),
    ("МОРОЗОВА ЕЛЕНА ВИКТОРОВНА", "MP5519043", "4140396A008PB2", "г. Минск, пр-т Дзержинского, д. 19, кв. 88"),
]

# (merchant, mcc, city, sber_cat, flowly_cat_id, min_amt, max_amt)
EXPENSE_MERCHANTS_BYN = [
    ('SUPERMARKET "GREEN" BAPB', "5411", "MINSK", "Супермаркеты", 1, 2.5, 45.0),
    ("MAGAZIN EVROOPT", "5411", "G. MINSK", "Супермаркеты", 1, 3.0, 38.0),
    ('SHOP "SOSEDI"', "5411", "MINSK", "Супермаркеты", 1, 1.8, 25.0),
    ("SHOP SEM PYATNITS", "5921", "MINSK", "Супермаркеты", 1, 2.2, 18.0),
    ("RESTORAN DODO PIZZA", "5812", "MINSK", "Рестораны и кафе", 2, 18.0, 65.0),
    ("MAK.BY", "5814", "MINSK", "Рестораны и кафе", 3, 5.5, 28.0),
    ("BURGER-KING.BY", "5814", "MINSK", "Рестораны и кафе", 3, 6.0, 24.0),
    ("KOFEYNYA PARAGRAPH", "5814", "MINSK", "Рестораны и кафе", 4, 4.5, 19.0),
    ("VARKA", "5814", "MINSK", "Рестораны и кафе", 4, 4.0, 14.0),
    ("TRANSPORT PAYBYCARD.BY", "4111", "MINSK", "Транспорт", 5, 1.15, 2.3),
    ("YANDEX.GO", "4121", "MINSK", "Транспорт", 6, 6.5, 26.0),
    ("AZS N38 BELARUSNEFT", "5541", "MINSK", "Автомобиль", 7, 25.0, 95.0),
    ("APTEKA N26 BELPHARMACIA", "5912", "MINSK", "Здоровье и красота", 8, 8.5, 48.0),
    ('MED.CENTR "NORDIN"', "8011", "MINSK", "Здоровье и красота", 9, 45.0, 240.0),
    ("WILDBERRIES.BY", "5399", "MINSK", "Одежда и аксессуары", 10, 18.0, 180.0),
    ("GOLDAPPLE.BY", "5977", "MINSK", "Здоровье и красота", 10, 24.0, 160.0),
    ("ONLINE SERVICE A1", "4814", "MINSK", "Коммунальные платежи, связь, интернет", 11, 5.0, 35.0),
    ('KINOTEATR "SILVER SCREEN"', "7832", "MINSK", "Отдых и развлечения", 13, 12.0, 42.0),
]

EXPENSE_MERCHANTS_RUB = [
    ("PYATEROCHKA 61 SANKT-PETERBU RUS", "5411", "SANKT-PETERBURG", "Супермаркеты", 1, 95.0, 1850.0),
    ("LENTA-775 SANKT-PETERBU RUS", "5411", "SANKT-PETERBURG", "Супермаркеты", 1, 210.0, 2400.0),
    ("FRANKLINS BURGER SANKT-PETERBU RUS", "5814", "SANKT-PETERBURG", "Рестораны и кафе", 3, 250.0, 950.0),
    ("BULOCHNAYA 70 SANKT-PETERBU RUS", "5814", "SANKT-PETERBURG", "Рестораны и кафе", 4, 140.0, 620.0),
    ("BUSHE SPB RUS", "5812", "SANKT-PETERBURG", "Рестораны и кафе", 2, 320.0, 1200.0),
    ("METRO TPP SANKT-PETERBU RUS", "4111", "SANKT-PETERBURG", "Транспорт", 5, 70.0, 500.0),
    ("AVTOBUSNYJ PARK 1 TPP RUS", "4111", "SANKT-PETERBURG", "Транспорт", 5, 65.0, 150.0),
    ("PSKOV AZS 2 KIRISHI RUS", "5541", "KIRISHI", "Автомобиль", 7, 600.0, 3200.0),
    ("ZOLOTOE YABLOKO SANKT-PETERBU RUS", "5977", "SANKT-PETERBURG", "Здоровье и красота", 10, 890.0, 4500.0),
    ("KUCHENLAND HOME SANKT-PETERBU RUS", "5719", "SANKT-PETERBURG", "Одежда и аксессуары", 10, 1100.0, 5200.0),
    ("T2 MOSCOW RUS", "4814", "MOSCOW", "Коммунальные платежи, связь, интернет", 11, 200.0, 850.0),
    ("BUKVOED SANKT-PETERBU RUS", "5942", "SANKT-PETERBURG", "Отдых и развлечения", 13, 450.0, 2100.0),
]


@dataclass
class SyntheticOp:
    dt: datetime
    posting_dt: datetime
    amount: Decimal
    op_amount: Decimal
    currency: str
    op_type: str  # EXPENSE | INCOME | TRANSFER
    merchant: str
    city: str | None
    mcc: str | None
    sber_category: str
    flowly_category_id: int | None
    note: str
    transfer_direction: str | None = None  # INCOMING | OUTGOING (for TRANSFER)
    is_pending: bool = False
    is_zero_noise: bool = False  # например, капитализация 0.00 BYN в БНБ


def _is_credit(op: SyntheticOp) -> bool:
    return op.op_type == "INCOME" or (op.op_type == "TRANSFER" and op.transfer_direction == "INCOMING")


def _cents(rng: random.Random, low: float, high: float) -> Decimal:
    val = rng.randint(int(low * 100), int(high * 100))
    return Decimal(val) / Decimal(100)


def _fmt_ru_amount(val: Decimal) -> str:
    s = f"{val:,.2f}".replace(",", " ").replace(".", ",")
    return s


def _make_pdf(orientation: str = "P") -> FPDF:
    pdf = FPDF(orientation=orientation, unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_font("DejaVu", "", str(FONT_REGULAR))
    pdf.add_font("DejaVu", "B", str(FONT_BOLD))
    pdf.add_page()
    return pdf


def _generate_operations(
    rng: random.Random,
    bank: str,
    currency: str,
    count: int,
    start_date: date,
) -> list[SyntheticOp]:
    merchants = EXPENSE_MERCHANTS_RUB if currency == "RUB" else EXPENSE_MERCHANTS_BYN
    ops: list[SyntheticOp] = []
    cur_dt = datetime.combine(start_date, datetime.min.time()) + timedelta(hours=9)

    for idx in range(count):
        cur_dt += timedelta(hours=rng.randint(5, 36), minutes=rng.randint(0, 59))
        posting_dt = cur_dt + timedelta(days=rng.choice([0, 1, 2]))
        roll = rng.random()

        # Краевой случай БНБ: нулевая капитализация (должна отбрасываться парсером)
        if bank == "BNB" and idx == count // 3:
            ops.append(
                SyntheticOp(
                    dt=cur_dt,
                    posting_dt=cur_dt,
                    amount=Decimal("0.00"),
                    op_amount=Decimal("0.00"),
                    currency=currency,
                    op_type="INCOME",
                    merchant="Капитализация по вкладу",
                    city=None,
                    mcc=None,
                    sber_category="Прочие операции",
                    flowly_category_id=None,
                    note="Капитализация по вкладу",
                    is_zero_noise=True,
                )
            )
            continue

        # Краевой случай БНБ: money-back с 0.00 в валюте операции и >0 в валюте счёта
        if bank == "BNB" and idx == (2 * count) // 3:
            amt = _cents(rng, 1.0, 9.5)
            ops.append(
                SyntheticOp(
                    dt=cur_dt,
                    posting_dt=cur_dt,
                    amount=amt,
                    op_amount=Decimal("0.00"),
                    currency=currency,
                    op_type="INCOME",
                    merchant="Комиссионное вознаграждение (money-back)",
                    city=None,
                    mcc=None,
                    sber_category="Прочие операции",
                    flowly_category_id=15,
                    note="Комиссионное вознаграждение (money-back)",
                )
            )
            continue

        if roll < 0.14:
            # Пополнение / входящий перевод / возврат / кэшбэк
            if currency == "RUB":
                amt = _cents(rng, 1000, 15000)
                merchant = rng.choice(["Перевод от И. Алексей Петрович", "VKLAD-KARTA"])
                op_type = "TRANSFER"
                transfer_dir: str | None = "INCOMING"
                cat_id: int | None = None
                sber_cat = "Перевод на карту" if "Перевод" in merchant else "Прочие операции"
            else:
                amt = _cents(rng, 25, 450)
                if bank == "ALFA" and rng.random() < 0.25:
                    merchant = "WILDBERRIES"
                    op_type = "INCOME"
                    transfer_dir = None
                    cat_id = 17
                    note = "WILDBERRIES (возврат средств)"
                elif bank == "ALFA" and rng.random() < 0.3:
                    merchant = "Альфа-Бонус"
                    op_type = "INCOME"
                    transfer_dir = None
                    cat_id = 15
                    note = 'Зачисление бонусов по программе лояльности "Альфа-Бонус"'
                else:
                    merchant = "BNB-Bank Cash" if bank == "BNB" else "ПОПОЛНЕНИЕ КАРТСЧЕТОВ ТЕРМИНАЛ 2709"
                    op_type = "TRANSFER"
                    transfer_dir = "INCOMING"
                    cat_id = None
                    note = merchant
                sber_cat = "Пополнение"

            ops.append(
                SyntheticOp(
                    dt=cur_dt,
                    posting_dt=cur_dt if bank == "ALFA" else posting_dt,
                    amount=amt,
                    op_amount=amt,
                    currency=currency,
                    op_type=op_type,
                    merchant=merchant,
                    city="MINSK" if currency == "BYN" else "MOSCOW",
                    mcc="6536" if bank == "BNB" else None,
                    sber_category=sber_cat,
                    flowly_category_id=cat_id,
                    note=note if currency == "BYN" else merchant,
                    transfer_direction=transfer_dir,
                )
            )
        elif roll < 0.24:
            # Перевод (автокопилка или межсчётовый перевод)
            if bank == "ALFA":
                amt = _cents(rng, 0.2, 4.5)
                ops.append(
                    SyntheticOp(
                        dt=cur_dt,
                        posting_dt=cur_dt,
                        amount=amt,
                        op_amount=amt,
                        currency=currency,
                        op_type="TRANSFER",
                        merchant="Копилка (округления)",
                        city="MINSK",
                        mcc=None,
                        sber_category="Перевод с карты",
                        flowly_category_id=None,
                        note="Перевод на копилку по механике От округлений",
                        transfer_direction="OUTGOING",
                    )
                )
            else:
                amt = _cents(rng, 500, 12000) if currency == "RUB" else _cents(rng, 10, 120)
                ops.append(
                    SyntheticOp(
                        dt=cur_dt,
                        posting_dt=cur_dt,
                        amount=amt,
                        op_amount=amt,
                        currency=currency,
                        op_type="TRANSFER",
                        merchant="KARTA-VKLAD" if bank == "SBER" else "BNB-Bank P2P",
                        city="MINSK" if currency == "BYN" else "MOSCOW",
                        mcc="6012" if bank == "BNB" else None,
                        sber_category="Перевод с карты",
                        flowly_category_id=None,
                        note="KARTA-VKLAD" if bank == "SBER" else "Перевод между счетами",
                        transfer_direction="OUTGOING",
                    )
                )
        else:
            # Обычный расход (или P2P-перевод с комиссией в Альфе)
            merch, mcc, city, sber_cat, cat_id, lo, hi = rng.choice(merchants)
            amt = _cents(rng, lo, hi)
            # Краевой случай Альфы: P2P с комиссией (сумма в валюте счёта != сумме операции)
            op_amt = amt
            op_type = "EXPENSE"
            transfer_dir = None
            if bank == "ALFA" and rng.random() < 0.08:
                op_amt = amt
                amt = amt + Decimal("1.24")
                merch = "ALFA P2P WEB INSNC"
                op_type = "TRANSFER"
                transfer_dir = "OUTGOING"
                cat_id = None

            ops.append(
                SyntheticOp(
                    dt=cur_dt,
                    posting_dt=cur_dt if bank == "ALFA" else posting_dt,
                    amount=amt,
                    op_amount=op_amt,
                    currency=currency,
                    op_type=op_type,
                    merchant=merch,
                    city=city,
                    mcc=mcc,
                    sber_category=sber_cat,
                    flowly_category_id=cat_id,
                    note=f"{cur_dt.strftime('%Y%m%d')} {city} Покупка товара / получение услуг {merch}",
                    transfer_direction=transfer_dir,
                )
            )

    # Для БНБ последнюю операцию иногда делаем "В обработке"
    if bank == "BNB" and ops and not ops[-1].is_zero_noise and rng.random() < 0.6:
        ops[-1].is_pending = True

    return ops


def _build_ground_truth(
    doc_id: str,
    bank_name: str,
    source_format: str,
    currency: str,
    opening: Decimal,
    ops: list[SyntheticOp],
) -> dict:
    total_income = Decimal("0.00")
    total_expense = Decimal("0.00")
    gt_ops = []
    skipped_zero = 0

    for op in ops:
        if op.is_zero_noise or op.amount == Decimal("0.00"):
            skipped_zero += 1
            continue

        if _is_credit(op):
            total_income += op.amount
        else:
            total_expense += op.amount

        gt_ops.append(
            {
                "dateTime": op.dt.strftime("%Y-%m-%dT%H:%M:%S"),
                "amount": float(op.amount),
                "currency": op.currency,
                "type": op.op_type,
                "transferDirection": op.transfer_direction,
                "merchant": op.merchant,
                "city": op.city,
                "mcc": op.mcc,
                "suggestedCategoryId": op.flowly_category_id,
                "note": op.note,
                "isPending": op.is_pending,
            }
        )

    closing = opening + total_income - total_expense
    dates = [op.dt.date() for op in ops if not op.is_zero_noise]

    return {
        "docId": doc_id,
        "sourceFormat": source_format,
        "bankName": bank_name,
        "currency": currency,
        "periodFrom": min(dates).isoformat() if dates else None,
        "periodTo": max(dates).isoformat() if dates else None,
        "summary": {
            "openingBalance": float(opening),
            "closingBalance": float(closing),
            "totalIncome": float(total_income),
            "totalExpense": float(total_expense),
            "isBalanceVerified": True,
            "discrepancy": 0.0,
        },
        "skippedZeroCount": skipped_zero,
        "operations": gt_ops,
    }


def generate_alfa_pdf(out_path: Path, rng: random.Random, doc_id: str, op_count: int) -> dict:
    client_name, passport, pid, address = rng.choice(SYNTHETIC_CLIENTS)
    iban = f"BY{rng.randint(10,99)}ALFA3014{rng.randint(10000000,99999999)}0000"
    start_d = date(2026, rng.randint(1, 9), rng.randint(1, 15))
    ops = _generate_operations(rng, "ALFA", "BYN", op_count, start_d)
    opening = _cents(rng, 200, 1500)
    gt = _build_ground_truth(doc_id, "Альфа-Банк", "ALFA_PDF", "BYN", opening, ops)

    pdf = _make_pdf("P")
    pdf.set_font("DejaVu", "B", 12)
    pdf.cell(0, 7, 'ЗАО "АЛЬФА-БАНК" — Выписка по банковскому счёту', new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("DejaVu", "", 8)
    header_lines = [
        f"Клиент: {client_name}",
        f"Документ, удостоверяющий личность: Паспорт РБ, {passport}, {pid}",
        f"Адрес регистрации: {address}",
        f"Счет: {iban} | Валюта счета: BYN",
        f"Период: {gt['periodFrom']} - {gt['periodTo']}",
        (
            f"Баланс на начало периода: {gt['summary']['openingBalance']:.2f} BYN | "
            f"Приход: {gt['summary']['totalIncome']:.2f} BYN | "
            f"Расход: -{gt['summary']['totalExpense']:.2f} BYN | "
            f"Баланс на конец периода: {gt['summary']['closingBalance']:.2f} BYN"
        ),
    ]
    for line in header_lines:
        pdf.cell(0, 4.5, line, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)

    pdf.set_font("DejaVu", "", 7.5)
    with pdf.table(col_widths=(24, 106, 30, 30), line_height=4.5) as table:
        hdr = table.row()
        for col in ("Дата", "Примечание", "Сумма в валюте счета", "Сумма в валюте операции"):
            hdr.cell(col)
        for op in reversed(ops):
            sign = "" if _is_credit(op) else "-"
            row = table.row()
            row.cell(op.posting_dt.strftime("%d.%m.%Y"))
            row.cell(op.note)
            row.cell(f"{sign}{op.amount:.2f} BYN")
            row.cell(f"{sign}{op.op_amount:.2f} BYN")

    pdf.output(str(out_path))
    return gt


def generate_sber_pdf(out_path: Path, rng: random.Random, doc_id: str, op_count: int) -> dict:
    client_name, _, _, _ = rng.choice(SYNTHETIC_CLIENTS)
    acc_num = f"40817 810 {rng.randint(10000,99999)} {rng.randint(1000000,9999999)}"
    start_d = date(2026, rng.randint(1, 9), rng.randint(1, 15))
    ops = _generate_operations(rng, "SBER", "RUB", op_count, start_d)
    opening = _cents(rng, 15000, 65000)
    gt = _build_ground_truth(doc_id, "Сбербанк", "SBER_PDF", "RUB", opening, ops)

    # Считаем бегущий остаток в хронологическом порядке
    running = opening
    balances: list[Decimal] = []
    for op in ops:
        running = running + op.amount if _is_credit(op) else running - op.amount
        balances.append(running)

    pdf = _make_pdf("P")
    pdf.set_font("DejaVu", "B", 12)
    pdf.cell(0, 7, "СБЕР — Выписка по платёжному счёту", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("DejaVu", "", 8)
    sber_header = [
        f"Владелец счёта: {client_name.title()} | Номер счёта: {acc_num} | Валюта: Российский рубль",
        f"Период: {gt['periodFrom']} - {gt['periodTo']}",
        (
            f"Остаток на начало: {_fmt_ru_amount(opening)} | "
            f"Пополнение: {_fmt_ru_amount(Decimal(str(gt['summary']['totalIncome'])))} | "
            f"Списание: {_fmt_ru_amount(Decimal(str(gt['summary']['totalExpense'])))} | "
            f"Остаток на конец: {_fmt_ru_amount(Decimal(str(gt['summary']['closingBalance'])))}"
        ),
    ]
    for line in sber_header:
        pdf.cell(0, 4.5, line, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)

    pdf.set_font("DejaVu", "", 7.2)
    with pdf.table(col_widths=(32, 92, 33, 33), line_height=4.2) as table:
        hdr = table.row()
        for col in (
            "ДАТА ОПЕРАЦИИ (МСК)\nДата обработки / код",
            "КАТЕГОРИЯ\nОписание операции",
            "СУММА В ВАЛЮТЕ СЧЁТА",
            "ОСТАТОК СРЕДСТВ",
        ):
            hdr.cell(col)

        for op, bal in reversed(list(zip(ops, balances))):
            auth = rng.randint(100000, 999999)
            # Инверсия знака Сбербанка: доход с "+", расход БЕЗ "-"
            amt_str = f"+{_fmt_ru_amount(op.amount)}" if _is_credit(op) else _fmt_ru_amount(op.amount)
            row = table.row()
            row.cell(f"{op.dt.strftime('%d.%m.%Y %H:%M')}\n{op.posting_dt.strftime('%d.%m.%Y')} {auth}")
            row.cell(f"{op.sber_category}\n{op.merchant}. Операция по карте ****3258")
            row.cell(amt_str)
            row.cell(_fmt_ru_amount(bal))

    pdf.output(str(out_path))
    return gt


def generate_bnb_pdf(out_path: Path, rng: random.Random, doc_id: str, op_count: int) -> dict:
    client_name, passport, pid, address = rng.choice(SYNTHETIC_CLIENTS)
    iban = f"BY{rng.randint(10,99)}BLNB3014{rng.randint(10000000,99999999)}5563"
    start_d = date(2026, rng.randint(1, 9), rng.randint(1, 15))
    ops = _generate_operations(rng, "BNB", "BYN", op_count, start_d)
    opening = _cents(rng, 100, 800)
    gt = _build_ground_truth(doc_id, "БНБ-Банк", "BNB_PDF", "BYN", opening, ops)

    running = opening
    balances: list[Decimal] = []
    for op in ops:
        if not op.is_zero_noise:
            running = running + op.amount if _is_credit(op) else running - op.amount
        balances.append(running)

    pdf = _make_pdf("L")  # Альбомная ориентация для 9 колонок БНБ
    pdf.set_font("DejaVu", "B", 11)
    pdf.cell(0, 6, 'ОАО «БНБ-Банк» — Выписка по счёту', new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("DejaVu", "", 7.5)
    bnb_header = [
        f"Владелец счёта: {client_name} | Паспорт: {passport} ({pid}) | Адрес: {address}",
        f"Номер счёта: {iban} | Валюта счёта: BYN - Белорусский рубль | Период: {gt['periodFrom']} - {gt['periodTo']}",
        (
            f"Остаток на начало периода: {gt['summary']['openingBalance']:.2f} BYN | "
            f"Поступления: +{gt['summary']['totalIncome']:.2f} BYN | "
            f"Списания: -{gt['summary']['totalExpense']:.2f} BYN | "
            f"Остаток на конец периода: {gt['summary']['closingBalance']:.2f} BYN"
        ),
    ]
    for line in bnb_header:
        pdf.cell(0, 4.2, line, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)

    pdf.set_font("DejaVu", "", 6.8)
    with pdf.table(col_widths=(30, 30, 34, 48, 28, 28, 28, 28, 17), line_height=4.0) as table:
        hdr = table.row()
        for col in (
            "Дата отображения",
            "Дата совершения",
            "Тип операции",
            "Описание",
            "Сумма в вал. оп.",
            "Сумма в вал. счёта",
            "Остаток",
            "Город",
            "MCC",
        ):
            hdr.cell(col)

        for op, bal in zip(ops, balances):
            if op.is_zero_noise:
                op_kind = "Капитализация по вкладу"
                desc = ""
                op_amt_str = "0.00 BYN"
                acc_amt_str = "0.00 BYN"
            elif _is_credit(op):
                op_kind = (
                    "Комиссионное вознаграждение (money-back)"
                    if op.op_amount == Decimal("0.00")
                    else "Пополнение наличными"
                )
                desc = "" if op.op_amount == Decimal("0.00") else op.merchant
                op_amt_str = f"{op.op_amount:.2f} BYN"
                acc_amt_str = f"{op.amount:.2f} BYN"
            else:
                op_kind = "Безналичная оплата" if op.op_type == "EXPENSE" else "Списание со счета"
                desc = op.merchant
                op_amt_str = f"- {op.op_amount:.2f} BYN"
                acc_amt_str = f"- {op.amount:.2f} BYN"

            row = table.row()
            row.cell("В обработке" if op.is_pending else op.posting_dt.strftime("%d.%m.%Y %H:%M:%S"))
            row.cell(op.dt.strftime("%d.%m.%Y %H:%M:%S"))
            row.cell(op_kind)
            row.cell(desc)
            row.cell(op_amt_str)
            row.cell(acc_amt_str)
            row.cell(f"{bal:.2f} BYN")
            row.cell(f"BLR {op.city}" if op.city else "")
            row.cell(op.mcc or "")

    pdf.output(str(out_path))
    return gt


def generate_money_flow_csv(out_path: Path, rng: random.Random, doc_id: str, op_count: int) -> dict:
    start_d = date(2026, rng.randint(1, 9), rng.randint(1, 15))
    cat_by_id = {c["id"]: c for c in FLOWLY_CATEGORIES}
    expense_ids = [c["id"] for c in FLOWLY_CATEGORIES if c["type"] == "EXPENSE"]
    income_ids = [c["id"] for c in FLOWLY_CATEGORIES if c["type"] == "INCOME"]
    accounts = ["Банковская карта", "Наличные"]
    tags_pool = ["", "", "", "Отпуск", "Моё хобби"]

    cur_dt = datetime.combine(start_d, datetime.min.time()) + timedelta(hours=8)
    rows = []
    gt_ops = []
    total_income = Decimal("0.00")
    total_expense = Decimal("0.00")

    for _ in range(op_count):
        cur_dt += timedelta(hours=rng.randint(4, 28), minutes=rng.randint(0, 59))
        roll = rng.random()
        acc = rng.choice(accounts)
        tag = rng.choice(tags_pool)

        if roll < 0.12:
            amt = _cents(rng, 25, 350)
            cat_id = rng.choice(income_ids)
            cat_name = cat_by_id[cat_id]["name"]
            rows.append([cur_dt.strftime("%Y-%m-%d %H:%M:%S"), acc, f"{amt:.2f}", "USD", cat_name, "", "", "", "", tag, "", ""])
            total_income += amt
            gt_ops.append(
                {
                    "dateTime": cur_dt.strftime("%Y-%m-%dT%H:%M:%S"),
                    "amount": float(amt),
                    "currency": "USD",
                    "type": "INCOME",
                    "merchant": None,
                    "city": None,
                    "mcc": None,
                    "suggestedCategoryId": cat_id,
                    "note": tag or None,
                    "isPending": False,
                }
            )
        elif roll < 0.20:
            amt = _cents(rng, 30, 300)
            target_acc = "Наличные" if acc == "Банковская карта" else "Банковская карта"
            rows.append([cur_dt.strftime("%Y-%m-%d %H:%M:%S"), acc, f"-{amt:.2f}", "USD", "", "", target_acc, f"{amt:.2f}", "USD", "", "", ""])
            total_expense += amt
            gt_ops.append(
                {
                    "dateTime": cur_dt.strftime("%Y-%m-%dT%H:%M:%S"),
                    "amount": float(amt),
                    "currency": "USD",
                    "type": "TRANSFER",
                    "merchant": target_acc,
                    "city": None,
                    "mcc": None,
                    "suggestedCategoryId": None,
                    "note": f"Перевод: {acc} -> {target_acc}",
                    "isPending": False,
                }
            )
        else:
            amt = _cents(rng, 2.5, 120)
            cat_id = rng.choice(expense_ids)
            cat_name = cat_by_id[cat_id]["name"]
            rows.append([cur_dt.strftime("%Y-%m-%d %H:%M:%S"), acc, f"-{amt:.2f}", "USD", cat_name, "", "", "", "", tag, "", ""])
            total_expense += amt
            gt_ops.append(
                {
                    "dateTime": cur_dt.strftime("%Y-%m-%dT%H:%M:%S"),
                    "amount": float(amt),
                    "currency": "USD",
                    "type": "EXPENSE",
                    "merchant": None,
                    "city": None,
                    "mcc": None,
                    "suggestedCategoryId": cat_id,
                    "note": tag or None,
                    "isPending": False,
                }
            )

    with out_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "Дата", "Счёт", "Сумма", "Валюта", "Категория", "Контрагент",
                "Перевод: Счёт", "Перевод: Сумма", "Перевод: Валюта", "Метки", "Место", "Примечание",
            ]
        )
        writer.writerows(reversed(rows))

    return {
        "docId": doc_id,
        "sourceFormat": "MONEY_FLOW_CSV",
        "bankName": "Money Flow",
        "currency": "USD",
        "periodFrom": gt_ops[0]["dateTime"][:10],
        "periodTo": gt_ops[-1]["dateTime"][:10],
        "summary": {
            "openingBalance": None,
            "closingBalance": None,
            "totalIncome": float(total_income),
            "totalExpense": float(total_expense),
            "isBalanceVerified": True,
            "discrepancy": 0.0,
        },
        "skippedZeroCount": 0,
        "operations": gt_ops,
    }


def rasterize_to_noisy_scan(src_pdf: Path, dst_pdf: Path, rng: random.Random) -> None:
    """Рендерит цифровой PDF в зашумлённый скан (PDF без текстового слоя) для проверки Tesseract OCR."""
    doc = pymupdf.open(str(src_pdf))
    images: list[Image.Image] = []
    for page in doc:
        pix = page.get_pixmap(dpi=165)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        angle = rng.uniform(-1.0, 1.0)
        img = img.rotate(angle, resample=Image.Resampling.BICUBIC, expand=False, fillcolor=(255, 255, 255))
        img = img.filter(ImageFilter.GaussianBlur(radius=0.35))
        images.append(img)
    doc.close()

    images[0].save(str(dst_pdf), "PDF", resolution=165.0, save_all=True, append_images=images[1:])


def main() -> None:
    rng = random.Random(42)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "categories.json").write_text(
        json.dumps(FLOWLY_CATEGORIES, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    plan = {
        "train": [("alfa", 3), ("sber", 3), ("bnb", 2), ("csv", 2)],
        "val": [("alfa", 4), ("sber", 4), ("bnb", 3), ("csv", 2), ("scan", 2)],
        "test": [("alfa", 6), ("sber", 6), ("bnb", 5), ("csv", 4), ("scan", 4)],
    }

    manifest: list[dict] = []
    scan_cycle = ["alfa", "sber", "bnb"]
    scan_idx = 0
    doc_counter = 1

    for split, items in plan.items():
        split_dir = DATA_DIR / split
        split_dir.mkdir(parents=True, exist_ok=True)

        for kind, n_docs in items:
            for _ in range(n_docs):
                doc_id = f"{split}_{doc_counter:03d}_{kind}"
                op_count = rng.randint(24, 36) if kind != "scan" else rng.randint(14, 22)

                if kind == "alfa":
                    file_path = split_dir / f"{doc_id}.pdf"
                    gt = generate_alfa_pdf(file_path, rng, doc_id, op_count)
                elif kind == "sber":
                    file_path = split_dir / f"{doc_id}.pdf"
                    gt = generate_sber_pdf(file_path, rng, doc_id, op_count)
                elif kind == "bnb":
                    file_path = split_dir / f"{doc_id}.pdf"
                    gt = generate_bnb_pdf(file_path, rng, doc_id, op_count)
                elif kind == "csv":
                    file_path = split_dir / f"{doc_id}.csv"
                    gt = generate_money_flow_csv(file_path, rng, doc_id, op_count)
                else:
                    base_kind = scan_cycle[scan_idx % len(scan_cycle)]
                    scan_idx += 1
                    tmp_pdf = split_dir / f"_{doc_id}_tmp.pdf"
                    file_path = split_dir / f"{doc_id}.pdf"
                    if base_kind == "alfa":
                        gt = generate_alfa_pdf(tmp_pdf, rng, doc_id, op_count)
                    elif base_kind == "sber":
                        gt = generate_sber_pdf(tmp_pdf, rng, doc_id, op_count)
                    else:
                        gt = generate_bnb_pdf(tmp_pdf, rng, doc_id, op_count)
                    rasterize_to_noisy_scan(tmp_pdf, file_path, rng)
                    tmp_pdf.unlink()
                    gt["sourceFormat"] = f"SCAN_{gt['sourceFormat']}"

                gt_path = split_dir / f"{doc_id}.ground_truth.json"
                gt_path.write_text(json.dumps(gt, ensure_ascii=False, indent=2), encoding="utf-8")

                manifest.append(
                    {
                        "docId": doc_id,
                        "split": split,
                        "sourceFormat": gt["sourceFormat"],
                        "bankName": gt["bankName"],
                        "currency": gt["currency"],
                        "file": str(file_path),
                        "groundTruth": str(gt_path),
                        "operationsCount": len(gt["operations"]),
                        "skippedZeroCount": gt["skippedZeroCount"],
                    }
                )
                doc_counter += 1

    (DATA_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    total_ops = sum(m["operationsCount"] for m in manifest)
    by_split = {s: sum(1 for m in manifest if m["split"] == s) for s in plan}
    by_ops = {s: sum(m["operationsCount"] for m in manifest if m["split"] == s) for s in plan}
    print(f"Сгенерировано документов: {len(manifest)} (операций: {total_ops})")
    for s in plan:
        print(f"  {s:5s}: {by_split[s]:2d} док., {by_ops[s]:4d} операций")


if __name__ == "__main__":
    main()