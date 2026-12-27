---
title: My pseudonymiser said it was done, and the ID numbers were still there
description: A script meant to strip names from a company’s files before they leave the company kept every column it didn’t recognise. ID numbers and salaries passed with exit code 0. Why a list of what to remove was the wrong list, and what the tool keeps now.
date: 2026-12-26
tags: [ff, privacy, python]
draft: true
---

FF is the [cash forecasting tool](/erol-blog/posts/walk-forward-not-k-fold/) I have written about before. So far it has only seen sample data. The next step is real exports from small businesses: cash flows, receivables, payables and payroll. Those files hold the names of customers, suppliers and employees, and FF doesn’t need any of them. It only needs to know that two rows belong to the same party.

So the files are cleaned before they leave the company. `pseudonymise.py` is one Python file that runs on the company’s own computer, with no installation and no network. It replaces every name with a stable code (`C0001` for a customer, `S0001` for a supplier, `E0001` for an employee), keeps the table of names and codes at the company, turns payroll into one total per day, and finally searches every remaining cell for every original name. Its exit code says how it went: 0 done, 1 done but review needed, 2 nothing written.

In December an agent-based security scan went through the repository. It named 47 possible weaknesses and then hit its usage limit before it could verify any of them, so I went through them by hand. Many came back to the same few causes. One was in this script, and it was the serious one. The tool hadn’t been given to anyone yet.

## A list of what to remove

The script knew several kinds of column. Names were coded. Descriptions were dropped, because free text names people the script can’t recognise. Contact and identity columns were dropped too, by header: `email`, `iban`, `tc_kimlik_no`, `vergi_no` and about thirty more. Headers are compared after folding Turkish letters and turning everything else into underscores, so `T.C. Kimlik No` becomes `t_c_kimlik_no`.

That one isn’t on the list. `tc_kimlik_no` is.

And a column the script didn’t recognise was kept as it was. It was only reported if it looked like it might hold names:

```python
if role is None:
    texts = {r[i].strip() for r in rows if r[i].strip()
             and not _DATE_LIKE.match(r[i].strip())
             and parse_amount(r[i], False) is None and parse_amount(r[i], True) is None}
    if len(texts) >= REVIEW_DISTINCT_TEXT:
        res.unrecognised_text[h] = len(texts)
```

Ten or more different text values meant “review this”. Anything that parsed as a number didn’t count as text, and an ID number parses as a number. So a column of national ID numbers was never even reported.

I ran the old version on four made-up rows:

```
Tarih,Kategori,Tutar,Personel,T.C. Kimlik No,Sicil No
2025-01-31,Maaş,30001,E0001,10000000146,1001
2025-01-31,Maaş,30002,E0002,10000000146,1002
2025-01-31,Kira,20000,,,
2025-02-28,Maaş,30001,E0001,10000000146,1001
```

The names are gone. The ID number, the staff number and each person’s salary are still there, and the exit code was 0.

## Why the salaries stayed

Payroll was supposed to become one total per day. The old code grouped payroll rows that differed only in their amounts, names, references or descriptions, and summed each group. `Sicil No`, the staff number, is none of those. So every employee’s row was a group of its own, there was nothing to sum, and the report said “payroll already one row per day”.

There were more ways around it. A payroll row was recognised by its category, and only by exact words such as `Maaş` or `Ücret`, so `Net Maaş` wasn’t payroll. A file without a category column wasn’t aggregated at all.

The names had smaller holes. A name shorter than four letters was never searched for, so a supplier called BİM inside a category stayed. A name in Arabic or Cyrillic folded down to an empty string, and every such name got the same code. A workbook with one sheet per customer put the customers’ names into the output file names.

Each of these was a case the lists hadn’t thought of. The lists could be made longer, but somebody else’s accounting software would still have a header I hadn’t seen.

## A list of what may stay

The fix turns the rule around. The script now keeps only what the study can use: dates, amounts, balances, categories, statuses, references and the coded names. Every other column is dropped:

```python
if role is None:
    if h.strip() or any(r[i].strip() for r in rows):
        res.unknown_columns.append(h)
    continue
```

The dropped headers are listed on the company’s screen, not in the report that is sent along, because a header can be a name too. If the study needs one of them, `--keep-column "Header"` brings it back, and `--party-column "Header"` codes it as names. A test checks that every header FF’s import understands still has a role, so nothing the import needs is dropped by accident.

The columns that stay are checked cell by cell. A reference that doesn’t look like a document number is blanked. So is any cell with an IBAN, a phone number, an e-mail address or an eleven-digit number that passes the checksum of a Turkish ID number:

```python
def _is_tckn(digits: str) -> bool:
    d = [int(c) for c in digits]
    return ((sum(d[0:9:2]) * 7 - sum(d[1:8:2])) % 10 == d[9]) and sum(d[:10]) % 10 == d[10]
```

Only numbers that pass the checksum are blanked, so other eleven-digit numbers stay.

Payroll is grouped by date, status and category, and by nothing else. Any row that is payroll or names an employee goes into that day’s total and carries no employee code. A word that starts like `maaş`, `bordro` or `personel` is enough to mark a row as payroll. The same four rows now come out like this:

```
Tarih,Kategori,Tutar,Personel
2025-01-31,Maaş,60003,
2025-01-31,Kira,20000,
2025-02-28,Maaş,30001,
```

February had only one payroll row, so its total is still one person’s pay. The script can’t fix that, but it says so in the report: “1 of them had only one row, so if that row was one person’s pay, the amount is still visible.”

Short names are searched as whole words, names in other scripts keep their own letters and get their own codes, sheets are numbered instead of named, and hidden sheets are skipped unless `--include-hidden-sheets` says otherwise. Every dropped column, blanked cell or skipped sheet makes the exit code 1, so “done” now means there was nothing left to look at.

## What it still can’t do

It can’t recognise a name nobody told it about inside a category. If a category reads “Rent, Mr Aksoy”, the script has no way to know that Aksoy is a person. So it prints every category value it kept, and someone at the company reads that list before the files go anywhere. I would rather say this plainly than pretend the tool covers it.

## What I took from it

A list of what to remove describes the files I had imagined. A list of what may stay describes what the study needs, and that is a list I can actually know. It is also shorter.

The other lesson is about exit code 0. The old script didn’t crash and didn’t warn. It did exactly what it was written to do, and it reported success on a file full of ID numbers. A tool like this has to be judged by what comes out of it, not by whether it finished.
